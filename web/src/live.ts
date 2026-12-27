/** The token table and launch form against real contracts: a local fork, or BSC testnet once deployed. */
import { BaseError, ContractFunctionRevertedError, formatEther, getAddress, InsufficientFundsError, isAddress, UserRejectedRequestError, type Address } from "viem";
import type { Backend, LaunchCard, Order, Report } from "./backend.ts";
import { createChain, localWallets, type HeldRecord, type Wallet } from "./chain.ts";
import { isLocal, type Deployment } from "./deployment.ts";
import { dropUnfinished, loadUnfinished, saveUnfinished } from "./draft.ts";
import { loadKeys, saveKey } from "./keys.ts";
import type { History } from "./lib/history.ts";
import { savedHistory } from "./lib/public.ts";
import { innerOf, newSecret } from "./lib/record.ts";
import { addressUrl, tokenUrl } from "./testnet-run.ts";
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
  /** Saved for a launch that was refused before its token existed. The next try takes it. */
  let spare: bigint | undefined;
  let creators: ReadonlyMap<Address, Address> | undefined;
  if (local && deployment.demoKey) saveKey(BigInt(deployment.demoKey));

  const walletAt = (address: string): Wallet => {
    const wallet = wallets.find((w) => w.address === address);
    if (!wallet) throw new Error("Connect a wallet first.");
    return wallet;
  };

  const card = async ({ token, tier }: { token: Address; tier: number }): Promise<LaunchCard> => ({
    id: token,
    ...(await chain.nameOf(token)),
    tier,
    url: local ? undefined : tokenUrl(token),
  });

  async function launch(order: Order, report: Report) {
    const creator = walletAt(order.wallet);
    const record = order.record === "none" ? undefined : held[Number(order.record)];
    if (order.record !== "none" && !record) throw new Error("That record is no longer unused. Pick another one.");
    if (record && (await chain.unused(record.tier)) < deployment.minSet) {
      throw new Error(`Too few unused tier ${record.tier} records to hide among. Launch without a record for now.`);
    }

    // Checked before anything is created, so a list that is behind cannot strand a token.
    if (record) await chain.leaves();

    let unfinished = loadUnfinished();
    const same = unfinished?.wallet === order.wallet && unfinished.name === order.name && unfinished.symbol === order.symbol;
    if (!unfinished || !same) {
      // Saved before anything is sent, so a closed tab cannot lose the next record.
      const next = (spare ??= newSecret());
      saveKey(next);
      report(0, "now", "Waiting for the network");
      const token = await chain.createToken(creator, order.name, order.symbol);
      unfinished = { wallet: order.wallet, name: order.name, symbol: order.symbol, token, next: String(next) };
      saveUnfinished(unfinished);
      spare = undefined;
    }
    const { token } = unfinished;
    const next = BigInt(unfinished.next);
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
    dropUnfinished();
    return {
      id: token as string,
      key: next,
      closing: record
        ? `${order.name} is open for buyers and shows tier ${record.tier}. Which record it was stays hidden`
        : `${order.name} is open for buyers. Sell out its curve to earn tier 1. You can buy it yourself to try`,
    };
  }

  return {
    source: local
      ? "Every launch on this local fork of BSC testnet, read from the chain"
      : "The newest launches on BSC testnet. Tier 1 means one sold-out launch, tier 2 means two. The tokens have no value",
    mode: local
      ? "Live on a local fork of BSC testnet. The button sends real transactions to it"
      : open
        ? "This creates a token on BSC testnet from your own wallet. It has no value, and your own share stays locked for 3 days"
        : "Launches are not open yet, because the service that signs them is off. You can already connect a wallet and prepare one",

    async shelf() {
      const secrets = loadKeys();
      const [launches, records, isUsed, known] = await Promise.all([
        chain.tokens(),
        chain.held(secrets),
        chain.isUsed(),
        chain.creators().catch(() => undefined),
      ]);
      held = records;
      creators = known;
      const unfinished = loadUnfinished();
      if (unfinished && launches.some(({ token }) => token === unfinished.token)) dropUnfinished();
      const isYours = ({ token }: { token: Address }) => wallets.some(({ address }) => address === known?.get(token));
      const shown = launches.filter((launch, i) => i < NEWEST || isYours(launch));
      return {
        wallets: wallets.map((w) => ({ value: w.address, label: w.label })),
        records: [
          ...held.map((r, i) => ({ value: String(i), label: `Tier ${r.tier}`, note: `${r.tier} sold-out ${r.tier === 1 ? "launch" : "launches"}` })),
          { value: "none", label: "None", note: "Start a first record" },
        ],
        launches: await Promise.all(shown.map(async (launch) => ({ ...(await card(launch)), yours: isYours(launch) }))),
        keys: secrets.map((secret) => ({ secret, tier: held.find((r) => r.secret === secret)?.tier, used: isUsed(secret) })),
      };
    },

    async read(token) {
      const { lockedFor, ...rest } = await chain.launch(token as Address);
      return { ...rest, lock: lockText(lockedFor) };
    },

    async find(address) {
      if (!isAddress(address, { strict: false })) throw new Error("That is not a token address. It starts with 0x and has 42 characters");
      const token = getAddress(address.toLowerCase());
      const tier = await chain.tierOf(token);
      if (tier !== undefined) return card({ token, tier });
      const why = (await chain.hasCode(token))
        ? "This address was not launched with Topeng, or its creator has not finished the launch. Its creator has proven nothing here"
        : "There is no token at this address on BSC testnet. Check the address, and whether the token is on another network";
      return { id: token, why, url: local ? undefined : addressUrl(token) };
    },

    pending(wallet) {
      const unfinished = loadUnfinished();
      return unfinished?.wallet === wallet ? unfinished : undefined;
    },

    launch,

    ...(!local && {
      browser: {
        async standing() {
          const { wallet, ...standing } = await checkWallet(chain, open);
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
    launchedBefore: (wallet) => (creators ? [...creators.values()].some((creator) => creator === wallet) : undefined),
    importKey(text) {
      if (!/^\d{20,80}$/.test(text)) throw new Error("A record key is a long number.");
      saveKey(BigInt(text));
    },
  };
}
