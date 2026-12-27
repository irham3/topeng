/** Everything the page reads from and writes to the chain. */
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Account,
  type Address,
  type ContractFunctionParameters,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";

import { coreAbi, encodeCreateArgs, recordsAbi, tokenAbi, wbnbAbi, PHASE_MIGRATED } from "./lib/openfour.ts";
import { bscTestnet } from "./lib/chain-config.ts";
import { emptyHistory, extendHistory, UNSETTLED, type History } from "./lib/history.ts";
import type { Deployment } from "./deployment.ts";
import { innerOf, leafOf, nullifierOf, rootOf } from "./lib/record.ts";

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

export interface Source {
  /** Events that were collected earlier. Without them they are read from the first block. */
  saved?: () => Promise<History>;
  /** Nobody can launch yet, so the saved events are all there are. */
  complete?: boolean;
}

export function createChain(deployment: Deployment, { saved, complete = false }: Source = {}) {
  const transport = http(deployment.rpcUrl, { timeout: 120_000 });
  const client = createPublicClient({ chain: bscTestnet, transport });
  /** Twice the raise: the curve takes a little under one raise, and leaves the rest as WBNB. */
  const budget = BigInt(deployment.minRaise) * 2n;
  const records = { address: deployment.records, abi: recordsAbi } as const;

  async function send(wallet: Wallet, call: ContractFunctionParameters & { value?: bigint }): Promise<void> {
    const signing = createWalletClient({
      account: wallet.signer,
      chain: bscTestnet,
      transport: wallet.provider ? custom(wallet.provider) : transport,
    });
    const { request } = await patiently(() => client.simulateContract({ ...call, account: wallet.signer }));
    const receipt = await client.waitForTransactionReceipt({ hash: await signing.writeContract(request) });
    if (receipt.status !== "success") throw new Error("The transaction reverted.");
  }

  /** Events that are deep enough to keep. */
  let kept: History | undefined;
  /** A token never changes its creator. */
  const creatorOf = new Map<Address, Address>();

  async function history(): Promise<History> {
    kept ??= saved ? await saved() : emptyHistory(deployment.startBlock);
    if (complete) return kept;
    const latest = Number(await client.getBlockNumber({ cacheTime: 0 }));
    kept = await extendHistory(client, deployment.records, kept, latest - UNSETTLED, REACH);
    return extendHistory(client, deployment.records, kept, latest, REACH);
  }

  /** The leaves, only when they are the whole tree. A proof on part of it would be refused. */
  async function leaves() {
    const [{ records: found }, root] = await Promise.all([history(), client.readContract({ ...records, functionName: "root" })]);
    const list = found.map(({ leaf, tier }) => ({ leaf: BigInt(leaf), tier: BigInt(tier) }));
    if (rootOf(list.map((record) => record.leaf)) !== root) {
      throw new Error("The list of records is behind the chain. Try again in a minute, or launch without a record.");
    }
    return list;
  }

  return {
    leaves,
    balance: (address: Address) => client.getBalance({ address }),
    gasPrice: () => client.getGasPrice(),
    budget,

    /** The newest launches first. */
    async tokens(count: number): Promise<{ token: Address; name: string; symbol: string; tier: number }[]> {
      const { tokens } = await history();
      return Promise.all(
        tokens
          .slice(-count)
          .reverse()
          .map(async ({ token, tier }) => {
            const read = { address: token, abi: tokenAbi } as const;
            const [name, symbol] = await Promise.all([
              client.readContract({ ...read, functionName: "name" }),
              client.readContract({ ...read, functionName: "symbol" }),
            ]);
            return { token, name, symbol, tier };
          }),
      );
    },

    /** Everyone who launched here. All creators are read, so the RPC does not learn whose wallet is being checked. */
    async creators(): Promise<Set<Address>> {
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
      return new Set(creatorOf.values());
    },

    async unused(tier: number): Promise<number> {
      return Number(await client.readContract({ ...records, functionName: "unusedRecords", args: [BigInt(tier)] }));
    },

    async launch(token: Address) {
      const [[, attachedAt, tier, settled], lockedUntil, phase, block, deadline] = await Promise.all([
        client.readContract({ ...records, functionName: "launches", args: [token] }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "lockedUntil" }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "tokenPhase" }),
        client.getBlock(),
        client.readContract({ ...records, functionName: "SETTLE_DEADLINE" }),
      ]);
      const unused = await client.readContract({ ...records, functionName: "unusedRecords", args: [BigInt(tier)] });
      return {
        tier,
        settled,
        unused: Number(unused),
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

    async createToken(wallet: Wallet, name: string, symbol: string): Promise<Address> {
      const now = (await client.getBlock()).timestamp;
      const createArgs = encodeCreateArgs({
        presetId: BigInt(deployment.presetId),
        requestId: BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)),
        validUntil: now + 3600n,
        name,
        symbol,
        raiseAmount: BigInt(deployment.minRaise),
        wbnb: deployment.wbnb,
      });
      const response = await fetch("/api/sign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ creator: wallet.address, createArgs }),
      });
      if (!response.ok) throw new Error(`The launch was not signed: ${await response.text()}.`);
      const { signature } = (await response.json()) as { signature: Hex };
      const call = {
        address: deployment.core,
        abi: coreAbi,
        functionName: "createToken",
        args: [createArgs, signature],
      } as const;
      const { result } = await client.simulateContract({ ...call, account: wallet.signer });
      await send(wallet, call);
      // Public from here on, even if attaching its record fails and no event names it.
      creatorOf.set(result, wallet.address);
      return result;
    },

    attachFresh: (wallet: Wallet, token: Address, nextInner: bigint) =>
      send(wallet, { ...records, functionName: "attachFresh", args: [token, nextInner] }),

    attachProven: (
      wallet: Wallet,
      token: Address,
      tier: number,
      proof: { root: bigint; nullifier: bigint; nextInner: bigint; proof: Hex },
    ) =>
      send(wallet, {
        ...records,
        functionName: "attachProven",
        args: [token, BigInt(tier), proof.root, proof.nullifier, proof.nextInner, proof.proof],
      }),

    settle: (wallet: Wallet, token: Address) => send(wallet, { ...records, functionName: "settle", args: [token] }),

    async buy(wallet: Wallet, token: Address): Promise<void> {
      const weth = { address: deployment.wbnb, abi: wbnbAbi } as const;
      const [balance, allowance] = await Promise.all([
        client.readContract({ ...weth, functionName: "balanceOf", args: [wallet.address] }),
        client.readContract({ ...weth, functionName: "allowance", args: [wallet.address, deployment.core] }),
      ]);
      if (balance < budget) {
        await send(wallet, { ...weth, functionName: "deposit", value: budget - balance });
      }
      if (allowance < budget) {
        await send(wallet, { ...weth, functionName: "approve", args: [deployment.core, budget] });
      }
      await send(wallet, {
        address: deployment.core,
        abi: coreAbi,
        functionName: "buyByBudget",
        args: [token, budget, 0n, 0n, "0x"],
      });
    },
  };
}

export type Chain = ReturnType<typeof createChain>;
