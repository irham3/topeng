/** What the token table and the launch form need, whether the answers come from a chain or from the recorded run. */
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
}

export interface Reading {
  /** Unused records at the shown tier: the crowd this creator hides in. */
  unused: number;
  graduated: boolean;
  settled: boolean;
  /** Not sold out after the deadline, so its creator may give up on it. */
  expired: boolean;
  /** How long the creator's own tokens stay locked, in words. */
  lock: string;
}

export interface KeyRow {
  secret: bigint;
  /** Undefined while it waits to settle, or once it is spent. */
  tier?: number;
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
}

/** Turns an error into a sentence for the person reading it. */
export type Reason = (error: unknown) => string;

export interface BrowserWallet {
  standing: () => Promise<Standing>;
  disconnect: () => Promise<void>;
  watch: (changed: () => void) => void;
}

/** The parts that send transactions. Absent when the page replays the recorded run. */
export interface ChainActions {
  /** Absent on a local fork, which brings its own demo wallets. */
  browser?: BrowserWallet;
  /** The button that buys a whole curve, with its price. */
  buyLabel: string;
  buy: (launch: string, wallet: string) => Promise<void>;
  settle: (launch: string, wallet: string) => Promise<void>;
  importKey: (text: string) => void;
  /** An earlier launch from this wallet gives a hidden record away. Undefined when that could not be read. */
  launchedBefore: (wallet: string) => boolean | undefined;
}

export interface Backend {
  /** What the switch above the form calls it. */
  name: string;
  /** Where the token table gets its answers. */
  source: string;
  /** What the launch form will do when it is sent. */
  mode: string;
  shelf: () => Promise<Shelf>;
  read: (launch: string) => Promise<Reading>;
  /** Resolves with a closing sentence. */
  launch: (order: Order, report: Report) => Promise<{ id: string; closing: string }>;
  chain?: ChainActions;
}
