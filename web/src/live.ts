/** The token table and launch form against real contracts: a local fork, or BSC testnet once deployed. */
import { BaseError, ContractFunctionRevertedError, formatEther, getAddress, HttpRequestError, InsufficientFundsError, RpcRequestError, isAddress, TimeoutError, UserRejectedRequestError, type Address } from "viem";
import type { Backend, LaunchCard, Order, Report } from "./backend.ts";
import { createChain, localWallets, type HeldRecord, type Stage, type Wallet } from "./chain.ts";
import { isLocal, type Deployment } from "./deployment.ts";
import { dropUnfinished, loadUnfinished, saveUnfinished, waitingFor, type Unfinished } from "./draft.ts";
import { loadKeys, saveKey } from "./keys.ts";
import { isHistory, type History } from "./lib/history.ts";
import { savedHistory } from "./lib/public.ts";
import { FIELD, innerOf, newSecret } from "./lib/record.ts";
import { Plain, Undone } from "./plain.ts";
import { makeProof } from "./prover.ts";
import { browserSent } from "./sent.ts";
import { isObject } from "./store.ts";
import { addressUrl, tokenUrl } from "./testnet-run.ts";
import { lockText, short } from "./ui.ts";
import { checkWallet, leaveWallet, watchWallet } from "./wallet.ts";

/** Rows in the token table. */
const NEWEST = 8;

/** EIP-1193: the person refused the request. */
const REFUSED = 4001;
const WALLET_BUSY = -32002;
/** Seconds that this computer's clock may differ from the chain's. */
const CLOCK_ERROR = 120;

const canStillSend = ({ call, until = 0 }: Unfinished) => Boolean(call) && until - CLOCK_ERROR > Date.now() / 1000;

const MEANING: Record<string, string> = {
  CoreErrBudgetNotExecutable: "The curve cannot take this buy. It may be sold out already",
  NullifierSpent: "This record was already shown on another launch. Pick another one",
  SetTooSmall: "Too few unused records at this tier to hide among. Launch without a record for now",
  UnknownRoot: "Many records were added while the proof was made. Try again to make a new one",
  NotSettleable: "The curve has not sold out, and its 7 days are not over",
  NotCreator: "Only the wallet that created the token can do this",
  AlreadySettled: "This launch is settled already",
};

const isRefusal = (error: unknown) =>
  (error instanceof BaseError && Boolean(error.walk((cause) => cause instanceof UserRejectedRequestError))) || (isObject(error) && error["code"] === REFUSED);

/** What went wrong, for the person reading it. The raw error goes to the console. */
export function reason(error: unknown): string {
  if (error instanceof Plain) return error.message;
  if (isRefusal(error)) return "You said no in the wallet";
  console.error(error);
  if (error instanceof BaseError) {
    const has = (...kinds: (abstract new (...args: never[]) => Error)[]) => Boolean(error.walk((cause) => kinds.some((kind) => cause instanceof kind)));
    const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? "no reason given";
      return MEANING[name] ?? `The contract would refuse this, so it was not sent (${name})`;
    }
    if (has(InsufficientFundsError)) return "This wallet has too little test BNB for that. Nothing was sent";
    if (has(HttpRequestError, RpcRequestError, TimeoutError)) return "BSC testnet did not answer. Check your connection, or try again in a minute";
  }
  if (isObject(error) && error["code"] === WALLET_BUSY) return "Your wallet already has a request open. Open the wallet and answer it first";
  if (error instanceof DOMException && error.name === "TimeoutError") return "Our server did not answer in time. Try again in a minute";
  return "That did not work. Check your wallet and your connection, then try again";
}

/** The host's list is newer than the one in this build. Both are checked against the contract before a proof. */
async function collected(): Promise<History> {
  try {
    const answer = await fetch("/api/records", { signal: AbortSignal.timeout(8_000) });
    if (answer.ok) {
      const history: unknown = await answer.json();
      if (isHistory(history)) return history;
      console.warn("The host's list of records is malformed, so the built-in one is used");
    }
  } catch (error) {
    console.warn("The host's list of records did not answer, so the built-in one is used", error);
  }
  return savedHistory;
}

/** Puts a transaction's stage in words, and speaks up when the wallet stays silent. */
function narrate(tell: (text: string) => void) {
  let timer = 0;
  const stage: Stage = (at, step = 1, of = 1) => {
    clearTimeout(timer);
    const which = of > 1 ? `Step ${step} of ${of}. ` : "";
    if (at === "sent") return tell(`${which}Sent, waiting for the network`);
    tell(`${which}Confirm in your wallet`);
    timer = window.setTimeout(() => tell(`${which}Still waiting. Open your wallet to confirm or refuse`), 45_000);
  };
  return { stage, stop: () => clearTimeout(timer) };
}

async function locked<T>(name: string, busy: string, run: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return run();
  return navigator.locks.request(name, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Plain(busy);
    return run();
  });
}

/** `open` says whether the host signs launches. */
export function live(deployment: Deployment, open: boolean): Backend {
  const local = isLocal(deployment);
  const chain = createChain(deployment, local ? { sent: browserSent } : { sent: browserSent, saved: collected, savedWillDo: !open });
  let wallets: Wallet[] = local ? localWallets() : [];
  let held: HeldRecord[] = [];
  let creators: ReadonlyMap<Address, Address> | undefined;
  if (local && deployment.demoKey) saveKey(BigInt(deployment.demoKey));

  const walletAt = (address: string): Wallet => {
    const wallet = wallets.find((w) => w.address === address);
    if (!wallet) throw new Plain("Connect a wallet first");
    return wallet;
  };

  const card = async ({ token, tier }: { token: Address; tier: number }): Promise<LaunchCard> => ({
    id: token,
    ...(await chain.nameOf(token)),
    tier,
    url: local ? undefined : tokenUrl(token),
  });

  /** Marks the tokens that exist. The page may have been closed while the wallet was still asking, and the answer was yes. */
  async function seen() {
    for (const launch of loadUnfinished()) {
      if (!launch.mined && (await chain.hasCode(launch.token))) saveUnfinished({ ...launch, created: true, mined: true });
    }
  }

  /** The step that a launch reached is reported by the function that runs it. */
  async function launch(order: Order, report: Report) {
    const creator = walletAt(order.wallet);
    const record = order.record === "none" ? undefined : held[Number(order.record)];
    if (order.record !== "none" && !record) throw new Plain("That record is no longer unused. Pick another one");
    const at = (step: 0 | 1 | 2) => narrate((text) => report(step, "now", text));
    /** Runs one transaction step with its own words. */
    const tell = async <T>(step: 0 | 1 | 2, run: (stage: Stage) => Promise<T>): Promise<T> => {
      const { stage, stop } = at(step);
      report(step, "now", "Reading the chain");
      return run(stage).finally(stop);
    };
    /** Keeps the launch, unless its create is over for good. */
    const orUndo = async <T>(launch: Unfinished, create: Promise<T>): Promise<T> => {
      try {
        return await create;
      } catch (error) {
        if (error instanceof Undone || isRefusal(error)) saveUnfinished({ ...launch, created: false, until: 0 });
        throw error;
      }
    };

    await seen();
    const known = loadUnfinished().find(({ wallet, name, symbol }) => wallet === order.wallet && name === order.name && symbol === order.symbol);
    const exists = Boolean(known && (await tell(1, (stage) => orUndo(known, chain.exists(known.token, stage)))));
    if (known?.mined && !exists) throw new Plain("The network has not caught up with your token yet. Try again in a minute");
    const attached = known && exists ? await tell(2, (stage) => chain.attached(known.token, stage)) : undefined;
    if (record && attached === undefined && (await chain.unused(record.tier)) < deployment.minSet) {
      throw new Plain(`Too few unused tier ${record.tier} records to hide among. Launch without a record for now`);
    }

    const started = known && (exists || canStillSend(known)) ? known : await prepare();
    if (attached === undefined) {
      const proof = await prove(started);
      if (!exists) await create(started);
      report(1, "done", short(started.token));
      await attach(started, proof);
    } else {
      report(0, "done", "Done earlier");
      report(1, "done", short(started.token));
    }
    const tier = await chain.attached(started.token);
    report(2, "done", tier ? `Tier ${tier} is on the token` : "Buys are open");
    dropUnfinished(started.token);
    return {
      id: started.token as string,
      key: BigInt(started.next),
      closing: tier
        ? `${order.name} is open for buyers and shows tier ${tier}. Which record it was stays hidden`
        : `${order.name} is open for buyers. Sell out its curve to earn tier 1. You can buy it yourself to try`,
    };

    async function prepare(): Promise<Unfinished> {
      report(0, "now", "Preparing");
      const prepared = await chain.prepareToken(creator, order.name, order.symbol);
      // A key whose create can no longer happen is taken again.
      const [free] = loadUnfinished().filter(({ mined, until = 0 }) => !mined && until + CLOCK_ERROR < Date.now() / 1000);
      if (free) dropUnfinished(free.token);
      return { wallet: order.wallet, name: order.name, symbol: order.symbol, ...prepared, next: free?.next ?? String(newSecret()), created: false };
    }
    async function create(launch: Unfinished) {
      if (!launch.call) throw new Error("This launch has no create call.");
      const { token, call } = launch;
      saveKey(BigInt(launch.next));
      saveUnfinished(launch);
      await tell(1, (stage) =>
        orUndo(
          launch,
          chain.createToken(creator, { token, call }, (now, step, of) => {
            if (now === "sent") saveUnfinished({ ...launch, created: true });
            stage(now, step, of);
          }),
        ),
      );
      saveUnfinished({ ...launch, created: true, mined: true });
    }
    /** Before the token exists, so a proof that fails costs nothing. */
    async function prove({ token, next }: Unfinished) {
      if (!record) return void report(0, "done", "Made in this browser");
      report(0, "now", "Proving in this browser. This can take a minute");
      const leaves = (await chain.leaves()).map(({ leaf }) => leaf);
      const start = performance.now();
      const proof = await makeProof({ secret: record.secret, tier: BigInt(record.tier), leaves, nextSecret: BigInt(next), token });
      report(0, "done", `Made in ${((performance.now() - start) / 1000).toFixed(1)} s`);
      return proof;
    }
    async function attach({ token, next }: Unfinished, proof: Awaited<ReturnType<typeof prove>>) {
      await tell(2, (stage) =>
        record && proof
          ? chain.attachProven(creator, token, record.tier, proof, stage)
          : chain.attachFresh(creator, token, innerOf(BigInt(next)), stage),
      );
    }
  }

  /** Two tabs would launch twice. */
  const alone = (order: Order, report: Report) =>
    locked("topeng.launch", "A launch is running in another tab of this browser. Finish it there first", () => launch(order, report));

  const walletNote = (address: Address) => {
    const before = launchedBefore(address);
    const now = local ? "" : "Connected now. ";
    if (before === undefined) return `${now}Its earlier launches could not be checked`;
    return now + (before ? "It launched here before, and buyers can see that" : "It has no launches here yet");
  };
  const launchedBefore = (wallet: string) => (creators ? [...creators.values()].some((creator) => creator === wallet) : undefined);

  /** One request at a time for each action, also across tabs. The wallet would show a second one otherwise. */
  async function trade(action: string, tell: (text: string) => void, run: (stage: Stage) => Promise<void>) {
    const { stage, stop } = narrate(tell);
    await locked(`topeng.${action}`, "This is already running. Answer the request in your wallet, or wait until it is confirmed", () => run(stage)).finally(stop);
  }

  return {
    source: local
      ? "Every launch on this local fork of BSC testnet, read from the chain"
      : "The newest launches on BSC testnet. Tier 1 means one sold-out launch, tier 2 means two. The tokens have no value",
    mode: local
      ? "Live on a local fork of BSC testnet. The button sends real transactions to it"
      : open
        ? "This creates a token on BSC testnet from your own wallet. It has no value, and your own share stays locked for 3 days"
        : "Launches are not open right now, because the service that signs them does not answer. You can already connect a wallet and prepare one",

    async shelf() {
      const secrets = loadKeys();
      const [launches, records, isUsed, known] = await Promise.all([
        chain.tokens(),
        chain.held(secrets),
        chain.isUsed(),
        chain.creators().catch((error: unknown) => void console.warn("Earlier launches could not be checked", error)),
      ]);
      held = records;
      creators = known;
      const crowds = await Promise.all(held.map(({ tier }) => chain.unused(tier)));
      for (const { token } of loadUnfinished()) if (launches.some((launch) => launch.token === token)) dropUnfinished(token);
      await seen();
      const isYours = ({ token }: { token: Address }) => wallets.some(({ address }) => address === known?.get(token));
      const shown = launches.filter((launch, i) => i < NEWEST || isYours(launch));
      return {
        wallets: wallets.map((w) => ({ value: w.address, label: w.label, note: walletNote(w.address) })),
        records: [
          ...held.map((r, i) => ({ value: String(i), label: `Tier ${r.tier}`, note: `${r.tier} sold-out ${r.tier === 1 ? "launch" : "launches"}, one of ${crowds[i]} unused records at this tier` })),
          { value: "none", label: "None", note: "Start a first record" },
        ],
        launches: await Promise.all(shown.map(async (launch) => ({ ...(await card(launch)), yours: isYours(launch) }))),
        keys: secrets.map((secret) => ({ secret, tier: held.find((r) => r.secret === secret)?.tier, used: isUsed(secret) })),
      };
    },

    async read(token) {
      const [{ lockedFor, ...rest }, fee] = await Promise.all([chain.launch(token as Address), chain.buyFee()]);
      return { ...rest, lock: lockText(lockedFor), buyFee: Number(formatEther(fee)).toPrecision(1) };
    },

    async find(address) {
      if (!isAddress(address, { strict: false })) throw new Plain("That is not a token address. It starts with 0x and has 42 characters");
      const token = getAddress(address.toLowerCase());
      const tier = await chain.tierOf(token);
      if (tier !== undefined) return card({ token, tier });
      const why = (await chain.hasCode(token))
        ? "This address was not launched with Topeng, or its creator has not finished the launch. Its creator has proven nothing here"
        : "There is no token at this address on BSC testnet. Check the address, and whether the token is on another network";
      return { id: token, why, url: local ? undefined : addressUrl(token) };
    },

    pending: (wallet, name, symbol) => {
      const waiting = waitingFor(wallet);
      return name === undefined ? waiting[0] : waiting.find((launch) => launch.name === name && launch.symbol === symbol);
    },

    elsewhere(wallet) {
      const left = loadUnfinished().find((launch) => launch.created && launch.wallet !== wallet);
      return left && { name: left.name, symbol: left.symbol, account: `${left.wallet.slice(0, 6)}…${left.wallet.slice(-4)}` };
    },

    launch: alone,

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
    buy: (token, wallet, tell) =>
      trade(`buy.${wallet}.${token}`, tell, async (stage) => {
        const buyer = walletAt(wallet);
        if (await chain.bought(buyer, token as Address, stage)) return;
        const { graduated } = await chain.launch(token as Address);
        if (graduated) throw new Plain("Somebody already bought the rest of this curve. Nothing was sent");
        await chain.buy(buyer, token as Address, stage).catch((error: unknown) => {
          if (!isRefusal(error)) throw error;
          throw new Plain("You said no in the wallet, so the curve was not bought. Test BNB that was already wrapped stays yours, and the next try uses it");
        });
      }),
    settle: (token, wallet, tell) => trade(`settle.${token}`, tell, (stage) => chain.settle(walletAt(wallet), token as Address, stage)),
    launchedBefore,
    importKey(text) {
      if (!/^\d{20,80}$/.test(text) || BigInt(text) >= FIELD) throw new Plain("That is not a record key. It is one long number, without spaces or letters");
      saveKey(BigInt(text));
      return BigInt(text);
    },
  };
}
