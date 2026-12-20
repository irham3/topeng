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
  keys.add(key);
  localStorage.setItem(STORE, JSON.stringify([...keys].map(String)));
}
