/** Transactions that left the wallet and are not settled yet. A reload picks them up instead of sending again. */
import type { Hex } from "viem";
import { isObject, read, write } from "./store.ts";

const STORE = "topeng.sent";

export interface Sent {
  hash: Hex;
  /** When it left the wallet, in milliseconds. */
  at: number;
}

export interface SentStore {
  get: (id: string) => Sent | undefined;
  put: (id: string, sent: Sent) => void;
  drop: (id: string) => void;
}

const isSent = (value: unknown): value is Sent =>
  isObject(value) && typeof value["hash"] === "string" && /^0x[0-9a-f]{64}$/i.test(value["hash"]) && typeof value["at"] === "number";

const all = (): Record<string, unknown> => {
  const saved = read(STORE);
  return isObject(saved) ? saved : {};
};

export const browserSent: SentStore = {
  get(id) {
    const found = all()[id];
    return isSent(found) ? found : undefined;
  },
  put(id, sent) {
    try {
      write(STORE, { ...all(), [id]: sent });
    } catch (error) {
      // The transaction is already out. Losing its trace must not look like a failed launch.
      console.warn("The transaction could not be remembered", error);
    }
  },
  drop(id) {
    const { [id]: gone, ...rest } = all();
    if (gone !== undefined) write(STORE, rest);
  },
};

/** For scripts, which have no browser. */
export function memorySent(): SentStore {
  const kept = new Map<string, Sent>();
  return { get: (id) => kept.get(id), put: (id, sent) => void kept.set(id, sent), drop: (id) => void kept.delete(id) };
}
