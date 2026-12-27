/** What a launch needs to survive a reload: the typed name, and a token that was created but never opened. */
import type { Address } from "viem";

const DRAFT = "topeng.draft";
const UNFINISHED = "topeng.unfinished";

export interface Draft {
  name: string;
  symbol: string;
}

/** Its record was never attached, so nobody can buy it. The next try finishes it instead of creating another. */
export interface Unfinished extends Draft {
  wallet: string;
  token: Address;
  /** The key of the record this launch can earn, as a decimal string. */
  next: string;
}

function read<T>(name: string): T | undefined {
  try {
    return (JSON.parse(localStorage.getItem(name) ?? "null") as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}

export const loadDraft = () => read<Draft>(DRAFT);
export const saveDraft = (draft: Draft) => localStorage.setItem(DRAFT, JSON.stringify(draft));

export const loadUnfinished = () => read<Unfinished>(UNFINISHED);
export const saveUnfinished = (launch: Unfinished) => localStorage.setItem(UNFINISHED, JSON.stringify(launch));
export const dropUnfinished = () => localStorage.removeItem(UNFINISHED);
