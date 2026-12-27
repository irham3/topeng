/** What a launch needs to survive a reload: the typed name, and tokens that are not open yet. */
import { isAddress, isHex, type Address, type Hex } from "viem";
import { isObject, read, write } from "./store.ts";

const DRAFT = "topeng.draft";
const UNFINISHED = "topeng.unfinished";

export interface Draft {
  name: string;
  symbol: string;
  /** The launch button was pressed, and nothing has come of it yet. */
  started?: boolean;
}

/** Saved before the wallet is asked. Its address is known by then, so the chain can say later whether it exists. */
export interface Unfinished extends Draft {
  wallet: string;
  token: Address;
  /** The key of the record this launch can earn, as a decimal string. */
  next: string;
  /** The transaction left the wallet, or the token was seen on the chain. */
  created: boolean;
  /** The token was seen on the chain. */
  mined?: boolean;
  /** The signed create call. It makes this token or nothing, so sending it twice cannot make two. */
  call?: readonly [Hex, Hex];
  /** When the signature ends, in seconds. Until then the wallet could still send the call. */
  until?: number;
}

const isDraft = (value: unknown): value is Draft & Record<string, unknown> =>
  isObject(value) &&
  typeof value["name"] === "string" &&
  typeof value["symbol"] === "string" &&
  (value["started"] === undefined || typeof value["started"] === "boolean");

const isUnfinished = (value: unknown): value is Unfinished =>
  isDraft(value) &&
  typeof value["wallet"] === "string" &&
  typeof value["token"] === "string" &&
  isAddress(value["token"], { strict: false }) &&
  typeof value["next"] === "string" &&
  /^\d{1,80}$/.test(value["next"]) &&
  typeof value["created"] === "boolean" &&
  (value["mined"] === undefined || typeof value["mined"] === "boolean") &&
  (value["until"] === undefined || typeof value["until"] === "number") &&
  (value["call"] === undefined || (Array.isArray(value["call"]) && value["call"].length === 2 && value["call"].every((part) => isHex(part))));

export function loadDraft(): Draft | undefined {
  const draft = read(DRAFT);
  return isDraft(draft) ? draft : undefined;
}

export function saveDraft(draft: Draft): void {
  try {
    write(DRAFT, draft);
  } catch (error) {
    // Only a typed name. The form works without it.
    console.warn("The draft could not be saved", error);
  }
}

export function loadUnfinished(): Unfinished[] {
  const saved = read(UNFINISHED);
  // Earlier versions kept a single one, and only after its token existed.
  const list: unknown[] = Array.isArray(saved) ? saved : isObject(saved) ? [{ ...saved, created: true }] : [];
  return list.filter(isUnfinished);
}

/** The newest comes first. */
export const saveUnfinished = (launch: Unfinished) =>
  write(UNFINISHED, [launch, ...loadUnfinished().filter(({ token }) => token !== launch.token)]);

export const dropUnfinished = (gone: Address) =>
  write(
    UNFINISHED,
    loadUnfinished().filter(({ token }) => token !== gone),
  );

/** Tokens of this wallet that exist, or are on their way, and that nobody can buy yet. */
export const waitingFor = (wallet: string) => loadUnfinished().filter((launch) => launch.created && launch.wallet === wallet);
