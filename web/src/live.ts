/** The token table and launch form against real contracts: a local fork, or BSC testnet once deployed. */
import { BaseError, ContractFunctionRevertedError, formatEther, InsufficientFundsError, UserRejectedRequestError, type Address } from "viem";
import type { Backend, Order, Report } from "./backend.ts";
import { createChain, localWallets, type HeldRecord, type Wallet } from "./chain.ts";
import { isLocal, type Deployment } from "./deployment.ts";
import { loadKeys, saveKey } from "./keys.ts";
import type { History } from "./lib/history.ts";
import { savedHistory } from "./lib/public.ts";
import { innerOf, newSecret } from "./lib/record.ts";
import { tokenUrl } from "./testnet-run.ts";
import { lockText, short } from "./ui.ts";
import { checkWallet, leaveWallet, watchWallet } from "./wallet.ts";

/** Rows in the token table. */
const NEWEST = 8;

/** EIP-1193: the person refused the request. */
const REFUSED = 4001;

const MEANING: Record<string, string> = {
  CoreErrBudgetNotExecutable: "The curve cannot take this buy. It may be sold out, or its creator has not attached a record.",
  NullifierSpent: "This record was already shown on another launch.",
  SetTooSmall: "Too few unused records at this tier to hide among.",
  UnknownRoot: "The tree moved on while the proof was made. Launch again to prove against the new one.",
  NotSettleable: "The curve has not sold out, and its 7 days are not over.",
  NotCreator: "Only the wallet that created the token can do this.",
};

/** The contract's own error name, with what it means for the person reading it. */
export function reason(error: unknown): string {
  if (error instanceof BaseError) {
    const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.data) {
      const name = revert.data.errorName;
      return MEANING[name] ? `${MEANING[name]} (${name})` : name;
    }
    if (error.walk((cause) => cause instanceof UserRejectedRequestError)) return "You said no in the wallet. Nothing was sent.";
    if (error.walk((cause) => cause instanceof InsufficientFundsError)) return "This wallet has too little test BNB for that.";
    return error.shortMessage.split("\n")[0]!.replace(/\.$/, "");
  }
  // Wallets answer with plain objects, not always with errors.
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code === REFUSED) return "You said no in the wallet. Nothing was sent.";
  return typeof message === "string" ? message : String(error);
}

/** The host's list is newer than the one in this build. Both are checked against the contract before a proof. */
async function collected(): Promise<History> {
  const answer = await fetch("/api/records").catch(() => undefined);
  return answer?.ok ? ((await answer.json()) as History) : savedHistory;
}

/** `open` says whether the host signs launches. */
export function live(deployment: Deployment, open: boolean): Backend {
  const local = isLocal(deployment);
  const chain = createChain(deployment, local ? {} : { saved: collected, complete: !open });
  let wallets: Wallet[] = local ? localWallets() : [];
  let held: HeldRecord[] = [];
  let creators: Set<string> | undefined;
  /** A token whose record was never attached. The next try finishes it instead of creating another. */
  let unfinished: { order: string; token: Address; next: bigint } | undefined;
  if (local && deployment.demoKey) saveKey(BigInt(deployment.demoKey));

  const walletAt = (address: string): Wallet => {
    const wallet = wallets.find((w) => w.address === address);
    if (!wallet) throw new Error("Connect a wallet first.");
    return wallet;
  };

  async function launch(order: Order, report: Report) {
    const creator = walletAt(order.wallet);
    const record = order.record === "none" ? undefined : held[Number(order.record)];
    if (order.record !== "none" && !record) throw new Error("That record is no longer unused. Pick another one.");
    if (record && (await chain.unused(record.tier)) < deployment.minSet) {
      throw new Error(`Too few unused tier ${record.tier} records to hide among. Launch without a record for now.`);
    }

    // Checked before anything is created, so a list that is behind cannot strand a token.
    if (record) await chain.leaves();

    const same = JSON.stringify([order.wallet, order.name, order.symbol]);
    if (unfinished?.order !== same) {
      // Saved before anything is sent, so a closed tab cannot lose the next record.
      const next = newSecret();
      saveKey(next);
      report(0, "now", "Waiting for the network");
      unfinished = { order: same, token: await chain.createToken(creator, order.name, order.symbol), next };
    }
    const { token, next } = unfinished;
    report(0, "done", short(token));

    if (record) {
      report(1, "now", "Proving in this browser");
      const added = await chain.leaves();
      const { proveRecord } = await import("./lib/prove.ts");
      const started = performance.now();
      const proof = await proveRecord({
        secret: record.secret,
        tier: BigInt(record.tier),
        leaves: added.map((r) => r.leaf),
        nextSecret: next,
        token,
      });
      report(1, "done", `Made in ${((performance.now() - started) / 1000).toFixed(1)} s`);
      report(2, "now", "Waiting for the network");
      await chain.attachProven(creator, token, record.tier, proof);
      report(2, "done", `Tier ${record.tier} is on the token`);
    } else {
      report(1, "done", "Saved in this browser. Keep a copy");
      report(2, "now", "Waiting for the network");
      await chain.attachFresh(creator, token, innerOf(next));
      report(2, "done", "Buys are open");
    }
    unfinished = undefined;
    return {
      id: token as string,
      closing: record
        ? `${order.name} is open for buyers and shows tier ${record.tier}. Which record it was stays hidden.`
        : `${order.name} is open for buyers. Sell out its curve to earn tier 1. You can buy it yourself under Check a token.`,
    };
  }

  return {
    name: "My wallet",
    source: local
      ? "Every launch on this local fork of BSC testnet, read from the chain"
      : `The newest launches on BSC testnet, up to ${NEWEST}. We deployed the OpenFour contracts there ourselves, and the tokens have no value`,
    mode: local
      ? "Live on a local fork of BSC testnet. The button sends real transactions to it"
      : "This creates a token on BSC testnet from your own wallet. It has no value",

    async shelf() {
      const secrets = loadKeys();
      const [launches, records, known] = await Promise.all([
        chain.tokens(NEWEST),
        chain.held(secrets),
        chain.creators().catch(() => undefined),
      ]);
      held = records;
      creators = known;
      return {
        wallets: wallets.map((w) => ({ value: w.address, label: w.label })),
        records: [
          ...held.map((r, i) => ({ value: String(i), label: `Tier ${r.tier}`, note: "Key in this browser" })),
          { value: "none", label: "None", note: "Start a first record" },
        ],
        launches: launches.map(({ token, name, symbol, tier }) => ({ id: token, name, symbol, tier, url: local ? undefined : tokenUrl(token) })),
        keys: secrets.map((secret) => ({ secret, tier: held.find((r) => r.secret === secret)?.tier })),
      };
    },

    async read(token) {
      const { lockedFor, ...rest } = await chain.launch(token as Address);
      return { ...rest, lock: lockText(lockedFor) };
    },

    launch,

    chain: {
      ...(!local && {
        browser: {
          async standing() {
            const { wallet, ...standing } = await checkWallet(chain);
            wallets = wallet ? [wallet] : [];
            return standing;
          },
          disconnect: leaveWallet,
          watch: watchWallet,
        },
      }),
      buyLabel: local ? "Buy the whole curve" : `Buy the whole curve, about ${formatEther(BigInt(deployment.minRaise))} tBNB`,
      buy: (token, wallet) => chain.buy(walletAt(wallet), token as Address),
      settle: (token, wallet) => chain.settle(walletAt(wallet), token as Address),
      launchedBefore: (wallet) => creators?.has(wallet),
      importKey(text) {
        if (!/^\d{20,80}$/.test(text)) throw new Error("A record key is a long number.");
        saveKey(BigInt(text));
      },
    },
  };
}
