/** What the token table, the launch form and the keys need from a chain. */
export interface Choice {
  value: string;
  label: string;
  /** A second, smaller line. */
  note?: string;
  disabled?: boolean;
}

export interface Order {
  wallet: string;
  /** Index into the held records, or "none". */
  record: string;
  name: string;
  symbol: string;
}

export interface LaunchCard {
  id: string;
  name: string;
  symbol: string;
  tier: number;
  /** The token on a block explorer, when it is on a public chain. */
  url?: string;
  /** The connected wallet launched it. */
  yours?: boolean;
}

export interface Reading {
  /** The wallet that launched it. */
  creator: string;
  graduated: boolean;
  settled: boolean;
  /** Not sold out after the deadline, so its creator may give up on it. */
  expired: boolean;
  /** How long the creator's own tokens stay locked, in words. */
  lock: string;
  /** The network fees of buying the curve, at most, as an amount of test BNB. */
  buyFee: string;
}

export interface KeyRow {
  secret: bigint;
  /** Undefined while it waits to settle, or once it is used. */
  tier?: number;
  used?: boolean;
}

export interface Shelf {
  wallets: Choice[];
  records: Choice[];
  launches: LaunchCard[];
  keys: KeyRow[];
}

export type StepState = "now" | "done" | "failed";
/** `detail` is markup written by a backend, never text from a chain or a form. */
export type Report = (step: 0 | 1 | 2, state: StepState, detail: string) => void;

/** An address that Topeng knows nothing about. That is an answer too. */
export interface NoRecord {
  id: string;
  why: string;
  /** The address on a block explorer, when it is on a public chain. */
  url?: string;
}

/** A token that this wallet created and that still waits for its record. */
export interface Pending {
  name: string;
  symbol: string;
}

/** One thing to do before a launch, and the button that does it. */
export interface Gate {
  text: string;
  /** What it says beside the record keys, when that differs. */
  textForKeys?: string;
  label: string;
  /** A link, or what the button runs. */
  act: string | (() => Promise<void>);
  also?: { label: string; url: string };
  /** It ends by itself, so keep looking. */
  waiting?: boolean;
}

/** The connected account, as the header shows it. */
export interface Account {
  label: string;
  network: string;
  /** Read only on the right network. */
  funds?: string;
}

/** Where the visitor's wallet stands: who is connected, and the one thing that stops a launch. */
export interface Standing {
  account?: Account;
  gate?: Gate;
  /** What launching costs, as an amount of test BNB. */
  fee?: string;
}

/** Turns an error into a sentence for the person reading it. */
export type Reason = (error: unknown) => string;

export interface BrowserWallet {
  standing: () => Promise<Standing>;
  disconnect: () => Promise<void>;
  watch: (changed: () => void) => void;
}

export interface Backend {
  /** Where the token table gets its answers. */
  source: string;
  /** What the launch form will do when it is sent. */
  mode: string;
  shelf: () => Promise<Shelf>;
  read: (launch: string) => Promise<Reading>;
  /** Any address a visitor brings. Rejects when it is not an address, or when the chain does not answer. */
  find: (address: string) => Promise<LaunchCard | NoRecord>;
  /** The newest token of this wallet that nobody can buy yet, or the one with that name. */
  pending: (wallet: string, name?: string, symbol?: string) => Pending | undefined;
  /** A token that another account of this browser started and did not finish. */
  elsewhere: (wallet: string) => (Pending & { account: string }) | undefined;
  /** Resolves with a closing sentence. */
  launch: (order: Order, report: Report) => Promise<{ id: string; closing: string; key: bigint }>;
  /** Absent on a local fork, which brings its own demo wallets. */
  browser?: BrowserWallet;
  /** The button that buys a whole curve, with its price. */
  buyLabel: string;
  /** `tell` gets a sentence each time the wallet or the network takes over. */
  buy: (launch: string, wallet: string, tell: (text: string) => void) => Promise<void>;
  settle: (launch: string, wallet: string, tell: (text: string) => void) => Promise<void>;
  /** Returns the key it added. */
  importKey: (text: string) => bigint;
  /** An earlier launch from this wallet gives a hidden record away. Undefined when that could not be read. */
  launchedBefore: (wallet: string) => boolean | undefined;
}
