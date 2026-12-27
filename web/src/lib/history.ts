/**
 * What the registry's events say: the record leaves, the launches and the spent markers.
 * Public RPCs drop old events, so a saved history is carried forward instead of read from the start each time.
 */
import { isAddress, parseEventLogs, type Address, type PublicClient } from "viem";

import { isObject } from "../store.ts";
import { recordsAbi } from "./openfour.ts";

/** Plain JSON, because it is a file in the repo and the body of `/api/records`. */
export interface History {
  /** The last block these events cover. */
  block: number;
  /** In index order. */
  records: { leaf: string; tier: number }[];
  tokens: { token: Address; tier: number }[];
  spent: string[];
}

export interface Reach {
  /** Blocks per request. */
  span: number;
  /** Requests at most. What is left is read the next time. */
  requests: number;
}

/** Blocks near the head may be missing on some nodes of a public RPC, so they are never saved. */
export const UNSETTLED = 40;

const BATCH = 8;

export const emptyHistory = (startBlock: number): History => ({ block: startBlock - 1, records: [], tokens: [], spent: [] });

export async function extendHistory(client: PublicClient, registry: Address, from: History, to: number, reach: Reach): Promise<History> {
  const starts: number[] = [];
  for (let start = from.block + 1; start <= to && starts.length < reach.requests; start += reach.span) starts.push(start);
  const endOf = (start: number) => Math.min(start + reach.span - 1, to);
  const last = starts.at(-1);
  if (last === undefined) return from;

  const next: History = { block: endOf(last), records: [...from.records], tokens: [...from.tokens], spent: [...from.spent] };
  for (let i = 0; i < starts.length; i += BATCH) {
    const answers = await Promise.all(
      starts.slice(i, i + BATCH).map((start) => client.getLogs({ address: registry, fromBlock: BigInt(start), toBlock: BigInt(endOf(start)) })),
    );
    for (const log of parseEventLogs({ abi: recordsAbi, logs: answers.flat() })) {
      if (log.eventName === "RecordAdded") {
        if (Number(log.args.index) !== next.records.length) throw new Error("The list of records has a gap.");
        next.records.push({ leaf: log.args.leaf.toString(), tier: Number(log.args.tier) });
      } else if (log.eventName === "Attached") next.tokens.push({ token: log.args.token, tier: Number(log.args.tier) });
      else if (log.eventName === "Spent") next.spent.push(log.args.nullifier.toString());
    }
  }
  return next;
}

const isCount = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const isDigits = (value: unknown) => typeof value === "string" && /^\d{1,80}$/.test(value);
const listOf = (value: unknown, fits: (item: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.every((item: unknown) => isObject(item) && fits(item));

/** It arrives over the network, and its tiers are written into the page. */
export const isHistory = (value: unknown): value is History =>
  isObject(value) &&
  isCount(value["block"]) &&
  listOf(value["records"], ({ leaf, tier }) => isDigits(leaf) && isCount(tier)) &&
  listOf(value["tokens"], ({ token, tier }) => typeof token === "string" && isAddress(token, { strict: false }) && isCount(tier)) &&
  Array.isArray(value["spent"]) &&
  value["spent"].every(isDigits);
