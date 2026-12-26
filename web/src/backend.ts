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

/** The parts that send transactions. Absent when the page replays the recorded run. */
export interface ChainActions {
  /** Present when wallets come from the browser. */
  connect?: () => Promise<void>;
  /** Buying the curve out is offered on the local fork only. */
  buy?: (launch: string, wallet: string) => Promise<void>;
  settle: (launch: string, wallet: string) => Promise<void>;
  importKey: (text: string) => void;
}

export interface Backend {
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
