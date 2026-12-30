/** Keeps the registry's events, because public RPCs drop them. Answers GET /api/records. */
import { BaseError, createPublicClient, http, type PublicClient } from "viem";

import { ARCHIVE_RPC, bscTestnet } from "../web/src/lib/chain-config.ts";
import { extendHistory, UNSETTLED, type History } from "../web/src/lib/history.ts";
import { publicDeployment, savedHistory } from "../web/src/lib/public.ts";
import { chainClient, type HostEnv, type Store } from "./host.ts";

const KEY = "history";
/** One bite. A refused request loses only its own bite, not the ones before it. */
const BITE = { span: 5_000, requests: 8 };
/** Most of a day of blocks. The host may make 50 requests for one answer. */
const BITES = 4;
/** One answer serves everyone for this long, so visitors cannot make the function flood the RPC. */
const FRESH_MS = 4_000;
/** Saving on every read would use up KV's daily writes. New events are always saved. */
const SAVE_EVERY = 2_000;

async function readStored(store: Store): Promise<History> {
  const text = await store.get(KEY);
  const stored = text ? (JSON.parse(text) as History) : savedHistory;
  return stored.block > savedHistory.block ? stored : savedHistory;
}

const reasonOf = (error: unknown) => (error instanceof BaseError ? error.details || error.shortMessage : String(error));

async function advance(env: HostEnv, from: History): Promise<History> {
  const recent: PublicClient = chainClient(env, 0);
  const to = Number(await recent.getBlockNumber({ cacheTime: 0 })) - UNSETTLED;
  const read = (client: PublicClient, history: History) => extendHistory(client, publicDeployment.records, history, to, BITE);

  let client = recent;
  let history = from;
  for (let bite = 0; bite < BITES && history.block < to; bite++) {
    try {
      history = await read(client, history).catch((error: unknown) => {
        if (client !== recent) throw error;
        console.warn("The default RPC has dropped these events, so the archive is asked:", reasonOf(error));
        client = createPublicClient({ chain: bscTestnet, transport: http(ARCHIVE_RPC, { retryCount: 0 }) });
        return read(client, history);
      });
    } catch (error) {
      console.warn(`The list stops at block ${history.block} for now:`, reasonOf(error));
      break;
    }
  }
  return history;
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
