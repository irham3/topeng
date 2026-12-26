/**
 * Moves `testnet/records.json` forward and checks it against the registry.
 *
 *   npm run records
 *
 * It reads through an RPC that keeps old events, slowly, because that RPC limits requests.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { createPublicClient, http } from "viem";

import run from "../testnet/run.json" with { type: "json" };
import { ARCHIVE_RPC, ARCHIVE_SPAN, bscTestnet } from "../web/src/lib/chain-config.ts";
import { emptyHistory, extendHistory, UNSETTLED, type History } from "../web/src/lib/history.ts";
import { recordsAbi } from "../web/src/lib/openfour.ts";
import { rootOf } from "../web/src/lib/record.ts";

const FILE = "testnet/records.json";
const PAUSE = 1_500;

const registry = run.contracts.records as `0x${string}`;
const client = createPublicClient({ chain: bscTestnet, transport: http() });
const archive = createPublicClient({ chain: bscTestnet, transport: http(ARCHIVE_RPC, { retryCount: 6, retryDelay: 2_000 }) });

let history: History = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : emptyHistory(run.contracts.startBlock);
const save = () => writeFileSync(FILE, `${JSON.stringify(history, null, 2)}\n`);

const to = Number(await client.getBlockNumber()) - UNSETTLED;
while (history.block < to) {
  history = await extendHistory(archive, registry, history, to, { span: ARCHIVE_SPAN, requests: 1 });
  save();
  await new Promise((done) => setTimeout(done, PAUSE));
}

const root = await client.readContract({ address: registry, abi: recordsAbi, functionName: "root", blockNumber: BigInt(to) }).catch(() =>
  client.readContract({ address: registry, abi: recordsAbi, functionName: "root" }),
);
if (rootOf(history.records.map((record) => BigInt(record.leaf))) !== root) {
  throw new Error(`${FILE} does not add up to the registry's root. A record may be newer than block ${to}: run this again.`);
}
console.log(`${history.records.length} records and ${history.tokens.length} launches up to block ${history.block}. The root matches the registry.`);
