/** Everything the page reads from and writes to the chain. */
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseEther,
  type Account,
  type Address,
  type ContractFunctionParameters,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";

import { coreAbi, encodeCreateArgs, recordsAbi, tokenAbi, wbnbAbi, PHASE_MIGRATED } from "./lib/openfour.ts";
import { bscTestnet } from "./lib/chain-config.ts";
import { innerOf, leafOf, nullifierOf } from "./lib/record.ts";

export interface Deployment {
  chainId: number;
  rpcUrl: string;
  core: Address;
  wbnb: Address;
  records: Address;
  presetId: number;
  minRaise: number | string;
  minSet: number;
  startBlock: number;
  demoKey?: string;
}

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

const LOG_SPAN = 5_000n;
const LOG_BATCH = 8;
const BUY_BUDGET = parseEther("2");

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export async function loadDeployment(): Promise<Deployment | null> {
  const response = await fetch("./deployment.json", { cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null;
  return (await response.json()) as Deployment;
}

export const isLocal = (deployment: Deployment) => new URL(deployment.rpcUrl).hostname === "127.0.0.1";

/** Anvil's public development accounts. Offered on a local fork only. */
export function localWallets(): Wallet[] {
  return [4, 5, 6].map((addressIndex) => {
    const account = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex });
    return { label: `Fresh demo wallet ${addressIndex - 3}`, address: account.address, signer: account };
  });
}

export async function injectedWallet(deployment: Deployment): Promise<Wallet> {
  const provider = window.ethereum;
  if (!provider) throw new Error("No browser wallet found.");
  const [address] = await provider.request({ method: "eth_requestAccounts" });
  const chainId = Number(await provider.request({ method: "eth_chainId" }));
  if (chainId !== deployment.chainId) throw new Error(`Switch your wallet to chain ${deployment.chainId}.`);
  return { label: `${address.slice(0, 6)}…${address.slice(-4)}`, address, signer: address, provider };
}

export function createChain(deployment: Deployment) {
  const transport = http(deployment.rpcUrl, { timeout: 120_000 });
  const client = createPublicClient({ chain: bscTestnet, transport });
  const records = { address: deployment.records, abi: recordsAbi } as const;

  async function send(wallet: Wallet, call: ContractFunctionParameters & { value?: bigint }): Promise<void> {
    const signing = createWalletClient({
      account: wallet.signer,
      chain: bscTestnet,
      transport: wallet.provider ? custom(wallet.provider) : transport,
    });
    const { request } = await client.simulateContract({ ...call, account: wallet.signer });
    const receipt = await client.waitForTransactionReceipt({ hash: await signing.writeContract(request) });
    if (receipt.status !== "success") throw new Error("The transaction reverted.");
  }

  async function events<Name extends "Attached" | "RecordAdded" | "Spent">(eventName: Name) {
    const latest = await client.getBlockNumber();
    const ranges: [bigint, bigint][] = [];
    for (let from = BigInt(deployment.startBlock); from <= latest; from += LOG_SPAN) {
      const to = from + LOG_SPAN - 1n;
      ranges.push([from, to < latest ? to : latest]);
    }
    const read = ([fromBlock, toBlock]: [bigint, bigint]): Promise<{ args: unknown }[]> =>
      client.getContractEvents({ ...records, eventName, fromBlock, toBlock, strict: true });
    const logs: { args: unknown }[] = [];
    for (let i = 0; i < ranges.length; i += LOG_BATCH) {
      logs.push(...(await Promise.all(ranges.slice(i, i + LOG_BATCH).map(read))).flat());
    }
    return logs;
  }

  const leaves = async () => (await events("RecordAdded")).map((log) => log.args as { leaf: bigint; tier: bigint });

  return {
    leaves,

    async tokens(): Promise<{ token: Address; label: string }[]> {
      const attached = await events("Attached");
      return Promise.all(
        attached.map(async (log) => {
          const { token } = log.args as { token: Address };
          const [name, symbol] = await Promise.all(
            (["name", "symbol"] as const).map((functionName) =>
              client.readContract({ address: token, abi: tokenAbi, functionName }),
            ),
          );
          return { token, label: `${name} (${symbol})` };
        }),
      );
    },

    async unused(tier: number): Promise<number> {
      return Number(await client.readContract({ ...records, functionName: "unusedRecords", args: [BigInt(tier)] }));
    },

    async launch(token: Address) {
      const [[, , tier, settled], lockedUntil, phase, block] = await Promise.all([
        client.readContract({ ...records, functionName: "launches", args: [token] }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "lockedUntil" }),
        client.readContract({ address: token, abi: tokenAbi, functionName: "tokenPhase" }),
        client.getBlock(),
      ]);
      const unused = await client.readContract({ ...records, functionName: "unusedRecords", args: [BigInt(tier)] });
      return {
        tier,
        settled,
        unused: Number(unused),
        graduated: phase === PHASE_MIGRATED,
        lockedFor: Number(lockedUntil - block.timestamp),
      };
    },

    /** Which of these keys own an unused record. */
    async held(secrets: readonly bigint[]): Promise<HeldRecord[]> {
      const [added, spends] = await Promise.all([leaves(), events("Spent")]);
      // Matched here, so the RPC never learns which spent records belong to this browser.
      const spent = new Set(spends.map((log) => (log.args as { nullifier: bigint }).nullifier));
      const found: HeldRecord[] = [];
      for (const secret of secrets) {
        const inner = innerOf(secret);
        // One key can own several leaves but spend only one, so take the highest tier.
        const [match] = added
          .filter((record) => record.leaf === leafOf(inner, record.tier))
          .sort((a, b) => Number(b.tier - a.tier));
        if (match && !spent.has(nullifierOf(secret))) found.push({ secret, tier: Number(match.tier) });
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
      if (!response.ok) throw new Error(`Create signature refused: ${await response.text()}`);
      const { signature } = (await response.json()) as { signature: Hex };
      const call = {
        address: deployment.core,
        abi: coreAbi,
        functionName: "createToken",
        args: [createArgs, signature],
      } as const;
      const { result } = await client.simulateContract({ ...call, account: wallet.signer });
      await send(wallet, call);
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
      if (balance < BUY_BUDGET) {
        await send(wallet, { ...weth, functionName: "deposit", value: BUY_BUDGET - balance });
      }
      if (allowance < BUY_BUDGET) {
        await send(wallet, { ...weth, functionName: "approve", args: [deployment.core, BUY_BUDGET] });
      }
      await send(wallet, {
        address: deployment.core,
        abi: coreAbi,
        functionName: "buyByBudget",
        args: [token, BUY_BUDGET, 0n, 0n, "0x"],
      });
    },
  };
}

export type Chain = ReturnType<typeof createChain>;
