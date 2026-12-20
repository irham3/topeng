/** Record keys, kept in this browser only. */
const STORE = "topeng.keys";

export function loadKeys(): bigint[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(saved) ? saved.map((key) => BigInt(String(key))) : [];
  } catch {
    return [];
  }
}

export function saveKey(key: bigint): void {
  const keys = new Set(loadKeys());
  const stored = localStorage.getItem(STORE);
  if (stored && keys.size === 0 && stored !== "[]") {
    throw new Error("The saved record keys cannot be read. Copy them out of this browser before adding more.");
  }
  keys.add(key);
  localStorage.setItem(STORE, JSON.stringify([...keys].map(String)));
}
