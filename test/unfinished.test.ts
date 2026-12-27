/** A launch that stopped halfway has to be found again, whatever else is in the browser's storage. */
import assert from "node:assert/strict";
import { test } from "node:test";

const kept = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, value: string) => void kept.set(name, value) },
});
const { loadUnfinished, saveUnfinished, waitingFor } = await import("../web/src/draft.ts");

const launch = (digit: string, created: boolean) => ({ name: "Klana", symbol: "KLN", wallet: "0xA", token: `0x${digit.repeat(40)}` as const, next: "7", created });

test("a second launch does not push out the first unfinished one", () => {
  saveUnfinished(launch("1", true));
  saveUnfinished(launch("2", true));
  saveUnfinished(launch("3", false));
  assert.deepEqual(waitingFor("0xA").map(({ token }) => token[2]), ["2", "1"]);
  assert.equal(waitingFor("0xB").length, 0);
});

test("the older format is read, and broken entries are left out", () => {
  const { created: _, ...older } = launch("4", true);
  kept.set("topeng.unfinished", JSON.stringify(older));
  assert.equal(loadUnfinished()[0]?.created, true);
  kept.set("topeng.unfinished", JSON.stringify([{ ...older, token: "0x12" }, 5, null]));
  assert.deepEqual(loadUnfinished(), []);
});
