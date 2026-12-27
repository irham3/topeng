/** Keeps the registry's events, because public RPCs drop them. Answers GET /api/records. */
import { createPublicClient, http, type PublicClient } from "viem";

import { ARCHIVE_RPC, bscTestnet } from "../web/src/lib/chain-config.ts";
import { extendHistory, UNSETTLED, type History } from "../web/src/lib/history.ts";
import { publicDeployment, savedHistory } from "../web/src/lib/public.ts";
import { chainClient, type HostEnv, type Store } from "./host.ts";

const KEY = "history";
/** Most of a day of blocks. The host may make 50 requests for one answer. */
const REACH = { span: 5_000, requests: 36 };
/** One answer serves everyone for this long, so visitors cannot make the function flood the RPC. */
const FRESH_MS = 4_000;
/** Saving on every read would use up KV's daily writes. New events are always saved. */
const SAVE_EVERY = 2_000;

async function readStored(store: Store): Promise<History> {
  const text = await store.get(KEY);
  const stored = text ? (JSON.parse(text) as History) : savedHistory;
  return stored.block > savedHistory.block ? stored : savedHistory;
}

async function advance(env: HostEnv, from: History): Promise<History> {
  const client: PublicClient = chainClient(env, 0);
  const to = Number(await client.getBlockNumber({ cacheTime: 0 })) - UNSETTLED;
  try {
    return await extendHistory(client, publicDeployment.records, from, to, REACH);
  } catch (error) {
    console.warn("The default RPC has dropped these events, so the archive is asked:", error instanceof Error ? error.name : "unknown error");
    const archive = createPublicClient({ chain: bscTestnet, transport: http(ARCHIVE_RPC, { retryCount: 0 }) });
    return extendHistory(archive, publicDeployment.records, from, to, REACH);
  }
}

let last: { at: number; history: History } | undefined;

export async function answerRecords(env: HostEnv): Promise<Response> {
  const store = env.TOPENG;
  // Without a store nothing can be kept, and the list in this build is still correct up to its block.
  if (!store) return Response.json(savedHistory, { headers: { "cache-control": "no-store" } });
  if (!last || Date.now() - last.at > FRESH_MS) {
    const stored = await readStored(store);
    // The browser checks the root and reads the newest blocks itself, so an older list is still useful.
    const history = await advance(env, stored).catch(() => stored);
    const grown = history.records.length + history.tokens.length > stored.records.length + stored.tokens.length;
    if (grown || history.block - stored.block > SAVE_EVERY) await store.put(KEY, JSON.stringify(history)).catch(() => undefined);
    last = { at: Date.now(), history };
  }
  return Response.json(last.history, { headers: { "cache-control": "no-store" } });
}
