/** Record keys, kept in this browser only. */
import { Plain } from "./plain.ts";
import { read, write } from "./store.ts";

const STORE = "topeng.keys";
const isKey = (key: unknown): key is string => typeof key === "string" && /^\d{1,80}$/.test(key);

export function loadKeys(): bigint[] {
  const saved = read(STORE);
  return Array.isArray(saved) ? saved.filter(isKey).map(BigInt) : [];
}

export function saveKey(key: bigint): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORE);
  } catch (error) {
    console.warn("The record keys could not be read", error);
  }
  const keys = new Set(loadKeys());
  if (stored && stored !== "[]" && !keys.size) {
    throw new Plain("The saved record keys cannot be read. Copy them out of this browser before adding more");
  }
  write(STORE, [...keys.add(key)].map(String));
}
