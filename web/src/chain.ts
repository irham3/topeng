/** Everything the page reads from and writes to the chain. */
import {
  createPublicClient,
  createWalletClient,
  custom,
  fallback,
  http,
  type Account,
  type Address,
  type ContractFunctionParameters,
  type EIP1193Provider,
  type Hex,
  getAddress,
  isHex,
  TransactionNotFoundError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";

import { coreAbi, encodeCreateArgs, recordsAbi, tokenAbi, wbnbAbi, PHASE_MIGRATED } from "./lib/openfour.ts";
import { bscTestnet } from "./lib/chain-config.ts";
import { emptyHistory, extendHistory, UNSETTLED, type History } from "./lib/history.ts";
import type { Deployment } from "./deployment.ts";
import { innerOf, leafOf, nullifierOf, rootOf } from "./lib/record.ts";
import { Plain, Undone } from "./plain.ts";
import { isObject } from "./store.ts";
import { memorySent, type Sent, type SentStore } from "./sent.ts";

export interface Wallet {
  label: string;
  address: Address;
  signer: Account | Address;
  provider?: EIP1193Provider;
}

export interface HeldRecord {
  secret: bigint;
  tier: number;
}

/** Blocks a visitor's browser reads by itself, about a day of them. */
const REACH = { span: 5_000, requests: 40 };
const CREATOR_BATCH = 20;
/** How long one press waits for the network. */
const PATIENCE = 120_000;
/** No node knows the transaction after this long, so it was dropped and may be sent again. */
const LOST_AFTER = 600_000;
/** Gas for wrapping, approving and buying a curve, from our testnet run. */
const BUY_GAS = 3_200_000n;
const HOST_LIMIT = 15_000;

/** Anvil's public development accounts. Offered on a local fork only. */
export function localWallets(): Wallet[] {
  return [4, 5, 6].map((addressIndex) => {
    const account = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex });
    return { label: `Fresh demo wallet ${addressIndex - 3}`, address: account.address, signer: account };
  });
}

/** A public RPC can answer from a node that has not seen the last transaction yet, so a refusal is asked again. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let left = 2; ; left--) {
    try {
      return await ask();
    } catch (error) {
      if (!left) throw error;
      await new Promise((done) => setTimeout(done, 1_200));
    }
  }
}

/** Where a transaction stands: with the person at the wallet, or with the network. */
export type Stage = (stage: "confirm" | "sent", step?: number, of?: number) => void;

/** A create call with the address its token will have. */
export interface Prepared {
  token: Address;
  /** The arguments and the host's signature on them. */
  call: readonly [Hex, Hex];
  /** When the signature ends, in seconds. */
  until: number;
}

/** A token names itself, and nothing limits how long that is. */
const clipped = (name: string) => (name.length > 40 ? `${name.slice(0, 40)}…` : name);

/** One spelling for each address, because tokens are compared by it. */
const withChecksums = (history: History): History => ({
  ...history,
  tokens: history.tokens.map(({ token, tier }) => ({ token: getAddress(token), tier })),
});

export interface Source {
  /** Remembers what was sent, so a reload does not send it twice. */
  sent?: SentStore;
  /** Events that were collected earlier. Without them they are read from the first block. */
  saved?: () => Promise<History>;
  /** Nobody can launch right now, so the saved events will do when newer ones cannot be read. */
  savedWillDo?: boolean;
}

export function createChain(deployment: Deployment, { saved, savedWillDo = false, sent = memorySent() }: Source = {}) {
  const publicRpcs = bscTestnet.rpcUrls.default.http;
  // Visitors get the next public RPC instead of a long wait. A fork has only itself, and reads from a slow archive.
  const transport =
    deployment.rpcUrl === publicRpcs[0]
      ? fallback(
          publicRpcs.map((url) => http(url, { timeout: 5_000, retryCount: 0 })),
          // An RPC that does not answer moves to the back. Speed alone changes nothing.
          { rank: { interval: 60_000, sampleCount: 3, timeout: 3_000, weights: { latency: 0, stability: 1 } } },
        )
      : http(deployment.rpcUrl, { timeout: 120_000 });
  const client = createPublicClient({ chain: bscTestnet, transport });
  const eachNode =
    deployment.rpcUrl === publicRpcs[0]
      ? publicRpcs.map((url) => createPublicClient({ chain: bscTestnet, transport: http(url, { timeout: 5_000, retryCount: 0 }) }))
      : [client];
  /** Twice the raise: the curve takes a little under one raise, and leaves the rest as WBNB. */
  const budget = BigInt(deployment.minRaise) * 2n;
  const records = { address: deployment.records, abi: recordsAbi } as const;

  /** The wallet can change its account or network while a launch runs. */
  async function checkSigner({ provider, address }: Wallet): Promise<void> {
    if (!provider) return;
    const [accounts, chainId] = await Promise.all([
      provider.request({ method: "eth_accounts" }),
      provider.request({ method: "eth_chainId" }),
    ]);
    if (Number(chainId) !== bscTestnet.id) throw new Plain("Your wallet is on another network now. Switch it back to BSC testnet");
    if (accounts[0]?.toLowerCase() !== address.toLowerCase()) {
      throw new Plain(`Your wallet now uses another account. Switch it back to ${address.slice(0, 6)}…${address.slice(-4)}`);
    }
  }

  async function settled(id: string, hash: Hex): Promise<void> {
    let cancelled = false;
    const receipt = await client
      .waitForTransactionReceipt({ hash, timeout: PATIENCE, onReplaced: ({ reason }) => (cancelled = reason !== "repriced") })
      .catch((cause: unknown) => {
        if (!(cause instanceof WaitForTransactionReceiptTimeoutError)) throw cause;
        throw new Plain("The network has not confirmed your transaction yet. It can still go through. Try again to keep waiting, and it will not be sent twice", { cause });
      });
    sent.drop(id);
    if (cancelled) throw new Undone("You cancelled this transaction in your wallet. Only its network fee was spent");
    if (receipt.status !== "success") throw new Undone("The contract refused this transaction. Only its network fee was spent");
  }

  /** False when no node has seen it for a while. Each one is asked, because one node can miss what another holds. */
  async function stillOut({ hash, at }: Sent): Promise<boolean> {
    if (Date.now() - at < LOST_AFTER) return true;
    const answers = await Promise.allSettled(eachNode.map((node) => node.getTransaction({ hash })));
    if (answers.some(({ status }) => status === "fulfilled")) return true;
    const unknown = answers.filter((answer) => answer.status === "rejected" && answer.reason instanceof TransactionNotFoundError).length;
    return unknown <= eachNode.length / 2;
  }

  /** Waits for a transaction from an earlier press or page, if there is one. */
  async function resume(id: string, stage: Stage): Promise<boolean> {
    const earlier = sent.get(id);
    if (!earlier) return false;
    if (!(await stillOut(earlier))) {
      sent.drop(id);
      return false;
    }
    stage("sent");
    await settled(id, earlier.hash);
    return true;
  }

  /** `id` names the action, so the same one never goes out twice. */
  async function send(
    wallet: Wallet,
    id: string,
    call: ContractFunctionParameters & { value?: bigint },
    stage: Stage = () => {},
  ): Promise<void> {
    if (await resume(id, stage)) return;
    await checkSigner(wallet);
    const signing = createWalletClient({
      account: wallet.signer,
      chain: bscTestnet,
      transport: wallet.provider ? custom(wallet.provider) : transport,
    });
    const { request } = await patiently(() => client.simulateContract({ ...call, account: wallet.signer }));
    stage("confirm");
    const hash = await signing.writeContract(request);
    sent.put(id, { hash, at: Date.now() });
    stage("sent");
    await settled(id, hash);
  }

  /** Events that are deep enough to keep. */
  let kept: History | undefined;
  /** A token never changes its creator. */
  const creatorOf = new Map<Address, Address>();

  async function history(): Promise<History> {
    kept ??= saved ? withChecksums(await saved()) : emptyHistory(deployment.startBlock);
    try {
      return await newest(kept);
    } catch (error) {
      if (!savedWillDo) throw error;
      console.warn("Newer launches could not be read", error);
      return kept;
    }
  }

  async function newest(from: History): Promise<History> {
    const latest = Number(await client.getBlockNumber({ cacheTime: 0 }));
    kept = await extendHistory(client, deployment.records, from, latest - UNSETTLED, REACH);
    return extendHistory(client, deployment.records, kept, latest, REACH);
  }

  /** The leaves, only when they are the whole tree. A proof on part of it would be refused. */
  async function leaves() {
    const [{ records: found }, root] = await Promise.all([history(), client.readContract({ ...records, functionName: "root" })]);
    const list = found.map(({ leaf, tier }) => ({ leaf: BigInt(leaf), tier: BigInt(tier) }));
    if (rootOf(list.map((record) => record.leaf)) !== root) {
      throw new Plain("The list of records is behind the chain. Try again in a minute, or launch without a record. Nothing was sent");
    }
    return list;
  }

  /** The tier shown on a token, or undefined when the registry does not know it. */
  async function tierOf(token: Address): Promise<number | undefined> {
    const [, attachedAt, tier] = await client.readContract({ ...records, functionName: "launches", args: [token] });
    return attachedAt ? tier : undefined;
  }

  /** The host's signature on a create call, which OpenFour asks for. */
  async function signature(creator: Address, createArgs: Hex): Promise<Hex> {
    const response = await fetch("/api/sign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ creator, createArgs }),
      signal: AbortSignal.timeout(HOST_LIMIT),
    });
    if (response.status === 429) throw new Plain("This wallet or network launched too often in the last hour. Try again later. Nothing was sent");
    const answer: unknown = response.ok ? await response.json() : await response.text();
    if (isObject(answer) && isHex(answer["signature"])) return answer["signature"];
    throw new Plain("Our server did not sign this launch. Try again in a minute. Nothing was sent", { cause: answer });
  }

  const createCall = (args: readonly [Hex, Hex]) =>
    ({ address: deployment.core, abi: coreAbi, functionName: "createToken", args }) as const;

  return {
    leaves,
    balance: (address: Address) => client.getBalance({ address }),
    gasPrice: () => client.getGasPrice(),
    budget,

    /** Every launch, the newest first. */
    async tokens(): Promise<History["tokens"]> {
      return [...(await history()).tokens].reverse();
    },

    async nameOf(token: Address): Promise<{ name: string; symbol: string }> {
      const read = { address: token, abi: tokenAbi } as const;
      const [name, symbol] = await Promise.all([
        client.readContract({ ...read, functionName: "name" }),
        client.readContract({ ...read, functionName: "symbol" }),
      ]);
      return { name: clipped(name), symbol: clipped(symbol) };
    },

    tierOf,

    hasCode: async (address: Address) => Boolean(await client.getCode({ address })),

    /** Everyone who launched here. All creators are read, so the RPC does not learn whose wallet is being checked. */
    async creators(): Promise<ReadonlyMap<Address, Address>> {
      const { block, tokens } = await history();
      // A list that stops early would clear a wallet it never looked at.
      if (block < Number(await client.getBlockNumber({ cacheTime: 0 })) - UNSETTLED) throw new Error("The list of launches is behind the chain.");
      const missing = tokens.map(({ token }) => token).filter((token) => !creatorOf.has(token));
      for (let i = 0; i < missing.length; i += CREATOR_BATCH) {
        await Promise.all(
          missing.slice(i, i + CREATOR_BATCH).map(async (token) => {
            creatorOf.set(token, await client.readContract({ address: token, abi: tokenAbi, functionName: "creator" }));
          }),
        );
      }
      return creatorOf;
    },

    /** Counted here, because asking the RPC about one tier would tell it which one this browser holds. */
    async unused(tier: number): Promise<number> {
      const { records: added, tokens } = await history();
      const shown = tokens.filter((token) => token.tier === tier).length;
      return added.filter((record) => record.tier === tier).length - shown;
    },

    async launch(token: Address) {
      const [[, attachedAt, tier, settled], lockedUntil, phase, block, deadline, creator] = await Promise.all([
        client.readContract({ ...records, functionName: "launches", args: [token] }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "lockedUntil" }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "tokenPhase" }),
        client.getBlock(),
        client.readContract({ ...records, functionName: "SETTLE_DEADLINE" }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "creator" }),
      ]);
      return {
        creator,
        tier,
        settled,
        graduated: phase === PHASE_MIGRATED,
        expired: phase !== PHASE_MIGRATED && block.timestamp >= attachedAt + deadline,
        lockedFor: Number(lockedUntil - block.timestamp),
      };
    },

    /** Which of these keys own an unused record. */
    async held(secrets: readonly bigint[]): Promise<HeldRecord[]> {
      const { records: added, spent } = await history();
      const found: HeldRecord[] = [];
      for (const secret of secrets) {
        const inner = innerOf(secret);
        // One key can own several leaves but spend only one, so take the highest tier.
        const [match] = added
          .filter((record) => record.leaf === leafOf(inner, BigInt(record.tier)).toString())
          .sort((a, b) => b.tier - a.tier);
        // Matched here, so the RPC never learns which spent records belong to this browser.
        if (match && !spent.includes(nullifierOf(secret).toString())) found.push({ secret, tier: match.tier });
      }
      return found;
    },

    /** Matched in this browser, like the records above. */
    async isUsed(): Promise<(secret: bigint) => boolean> {
      const spent = new Set((await history()).spent);
      return (secret) => spent.has(nullifierOf(secret).toString());
    },

    /** Signed by the host. The token's address does not depend on when the call is sent, so it can be proved for first. */
    async prepareToken(wallet: Wallet, name: string, symbol: string): Promise<Prepared> {
      const until = (await client.getBlock()).timestamp + 3600n;
      const createArgs = encodeCreateArgs({
        presetId: BigInt(deployment.presetId),
        requestId: BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)),
        validUntil: until,
        name,
        symbol,
        raiseAmount: BigInt(deployment.minRaise),
        wbnb: deployment.wbnb,
      });
      const call = [createArgs, await signature(wallet.address, createArgs)] as const;
      const { result } = await patiently(() => client.simulateContract({ ...createCall(call), account: wallet.signer }));
      return { token: result, call, until: Number(until) };
    },

    async createToken(wallet: Wallet, { token, call }: Pick<Prepared, "token" | "call">, stage?: Stage): Promise<void> {
      await send(wallet, `create:${token}`, createCall(call), stage);
      // Public from here on, even if attaching its record fails and no event names it.
      creatorOf.set(token, wallet.address);
    },

    /** Whether a create that was sent earlier made its token. Waits when it is still on its way. */
    async exists(token: Address, stage: Stage = () => {}): Promise<boolean> {
      if (await client.getCode({ address: token })) {
        sent.drop(`create:${token}`);
        return true;
      }
      return resume(`create:${token}`, stage);
    },

    async attachFresh(wallet: Wallet, token: Address, nextInner: bigint, stage?: Stage): Promise<void> {
      await send(wallet, `attach:${token}`, { ...records, functionName: "attachFresh", args: [token, nextInner] }, stage);
    },

    async attachProven(
      wallet: Wallet,
      token: Address,
      tier: number,
      proof: { root: bigint; nullifier: bigint; nextInner: bigint; proof: Hex },
      stage?: Stage,
    ): Promise<void> {
      const args = [token, BigInt(tier), proof.root, proof.nullifier, proof.nextInner, proof.proof] as const;
      await send(wallet, `attach:${token}`, { ...records, functionName: "attachProven", args }, stage);
    },

    /** Finishes an attach that was sent earlier. The answer is the tier on the token, once it has one. */
    async attached(token: Address, stage: Stage = () => {}): Promise<number | undefined> {
      const tier = await tierOf(token);
      if (tier === undefined) return (await resume(`attach:${token}`, stage)) ? tierOf(token) : undefined;
      sent.drop(`attach:${token}`);
      return tier;
    },

    settle: (wallet: Wallet, token: Address, stage?: Stage) =>
      send(wallet, `settle:${token}`, { ...records, functionName: "settle", args: [token] }, stage),

    /** What buying a whole curve costs in network fees, at most. */
    buyFee: async () => BUY_GAS * (await client.getGasPrice()),

    /** Finishes a buy that was sent earlier. */
    bought: (wallet: Wallet, token: Address, stage: Stage) => resume(`buy:${wallet.address}:${token}`, stage),

    async buy(wallet: Wallet, token: Address, stage: Stage = () => {}): Promise<void> {
      const id = `${wallet.address}:${token}`;
      const weth = { address: deployment.wbnb, abi: wbnbAbi } as const;
      // Settled first, so the balances below already count them.
      for (const what of ["wrap", "approve"]) await resume(`${what}:${id}`, stage);
      const [wrapped, allowance, funds, gasPrice] = await Promise.all([
        client.readContract({ ...weth, functionName: "balanceOf", args: [wallet.address] }),
        client.readContract({ ...weth, functionName: "allowance", args: [wallet.address, deployment.core] }),
        client.getBalance({ address: wallet.address }),
        client.getGasPrice(),
      ]);
      const missing = wrapped < budget ? budget - wrapped : 0n;
      if (funds < missing + BUY_GAS * gasPrice) throw new Plain("This wallet has too little test BNB for that. Nothing was sent");
      const calls = [
        ...(missing ? [["wrap", { ...weth, functionName: "deposit", value: missing }] as const] : []),
        ...(allowance < budget ? [["approve", { ...weth, functionName: "approve", args: [deployment.core, budget] }] as const] : []),
        ["buy", { address: deployment.core, abi: coreAbi, functionName: "buyByBudget", args: [token, budget, 0n, 0n, "0x"] }] as const,
      ];
      for (const [i, [what, call]] of calls.entries()) {
        await send(wallet, `${what}:${id}`, call, (at) => stage(at, i + 1, calls.length));
      }
    },
  };
}

export type Chain = ReturnType<typeof createChain>;
