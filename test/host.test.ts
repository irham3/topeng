/** The hosted functions: who gets a signature, and how the list of records grows. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { encodeAbiParameters, encodeEventTopics, numberToHex, recoverMessageAddress, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { answerRecords } from "../script/history.ts";
import type { HostEnv, Store } from "../script/host.ts";
import { answerSign } from "../script/signer.ts";
import { emptyHistory, extendHistory, type History } from "../web/src/lib/history.ts";
import { createDigest, encodeCreateArgs, recordsAbi } from "../web/src/lib/openfour.ts";
import { publicDeployment, savedHistory } from "../web/src/lib/public.ts";

const KEY: Hex = `0x${"11".repeat(32)}`;
const signer = privateKeyToAccount(KEY).address;
const CREATOR = "0x00000000000000000000000000000000000000A1";

const memory = (): Store => {
  const saved = new Map<string, string>();
  return { get: async (key) => saved.get(key) ?? null, put: async (key, value) => void saved.set(key, value) };
};

/** The core names `signer` as its create signer. */
globalThis.fetch = async (_url, init) => {
  const { id } = JSON.parse(String(init?.body)) as { id: number };
  return Response.json({ jsonrpc: "2.0", id, result: encodeAbiParameters([{ type: "address" }], [signer]) });
};

const createArgs = (raise = BigInt(publicDeployment.minRaise)) =>
  encodeCreateArgs({
    presetId: BigInt(publicDeployment.presetId),
    requestId: 1n,
    validUntil: BigInt(Math.floor(Date.now() / 1000) + 3600),
    name: "Klana",
    symbol: "KLN",
    raiseAmount: raise,
    wbnb: publicDeployment.wbnb,
  });
const ask = (env: HostEnv, args: Hex, creator = CREATOR, ip = "192.0.2.1") =>
  answerSign(
    new Request("https://topeng.test/api/sign", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify({ creator, createArgs: args }),
    }),
    env,
  );

test("signs nothing without its key and its store, or with a key the contracts do not know", async () => {
  assert.equal((await ask({ TOPENG: memory() }, createArgs())).status, 503);
  assert.equal((await ask({ SIGNER_KEY: KEY }, createArgs())).status, 503);
  assert.equal((await ask({ SIGNER_KEY: `0x${"22".repeat(32)}`, TOPENG: memory() }, createArgs())).status, 503);

  // The page asks this on every visit, so it must not look like a failure.
  const question = await answerSign(new Request("https://topeng.test/api/sign"), {});
  assert.equal(question.status, 200);
  assert.equal(((await question.json()) as { ready: boolean }).ready, false);
});

test("signs a plain launch, refuses another shape, and stops a wallet and a network that ask too often", async () => {
  const env = { SIGNER_KEY: KEY, TOPENG: memory() };
  const args = createArgs();
  const { signature } = (await (await ask(env, args)).json()) as { signature: Hex };
  assert.equal(await recoverMessageAddress({ message: { raw: createDigest(97, CREATOR, args) }, signature }), signer);
  assert.equal((await ask(env, createArgs(1n))).status, 400);

  for (let i = 0; i < 5; i++) assert.equal((await ask(env, args)).status, 200);
  assert.equal((await ask(env, args)).status, 429);

  // A stranger's requests do not use up this wallet, and one IPv6 line counts as one network.
  assert.equal((await ask(env, args, CREATOR, "192.0.2.2")).status, 200);
  for (let i = 0; i < 6; i++) assert.equal((await ask(env, args, CREATOR, `2001:db8:1:2::${i + 1}`)).status, 200);
  assert.equal((await ask(env, args, CREATOR, "2001:db8:1:2:ffff:1:2:3")).status, 429);

  const others = Array.from({ length: 15 }, (_, i) => numberToHex(i + 1, { size: 20 }));
  const answers = [];
  for (const other of others) answers.push((await ask(env, args, other)).status);
  assert.deepEqual(answers, [...Array<number>(14).fill(200), 429]);
});

test("reads events in steps, stops at its reach, and refuses a list with a gap", async () => {
  const registry = publicDeployment.records;
  const added = (index: bigint, block: number) => ({
    address: registry,
    topics: encodeEventTopics({ abi: recordsAbi, eventName: "RecordAdded", args: { index } }),
    data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [index + 7n, 1n]),
    blockNumber: BigInt(block),
  });
  const node = (logs: ReturnType<typeof added>[]) =>
    ({
      getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) =>
        logs.filter(({ blockNumber }) => blockNumber >= fromBlock && blockNumber <= toBlock),
    }) as unknown as PublicClient;

  const whole = node([added(0n, 100), added(1n, 125)]);
  const first = await extendHistory(whole, registry, emptyHistory(100), 130, { span: 10, requests: 2 });
  assert.deepEqual([first.block, first.records.length], [119, 1]);
  const second = await extendHistory(whole, registry, first, 130, { span: 10, requests: 2 });
  assert.deepEqual([second.block, second.records.map(({ leaf }) => leaf)], [130, ["7", "8"]]);
  await assert.rejects(extendHistory(node([added(1n, 125)]), registry, emptyHistory(100), 130, { span: 50, requests: 1 }), /gap/);
});

test("keeps what the archive gave before it refused", async () => {
  const signerFetch = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async (url, init) => {
    const { id, method } = JSON.parse(String(init?.body)) as { id: number; method: string };
    if (method === "eth_blockNumber") return Response.json({ jsonrpc: "2.0", id, result: numberToHex(savedHistory.block + 1_000_000) });
    const refused = String(url).includes("publicnode") || ++asked > 8;
    return Response.json({ jsonrpc: "2.0", id, ...(refused ? { error: { code: -32005, message: "limit exceeded" } } : { result: [] }) });
  };
  try {
    const store = memory();
    const { block } = (await (await answerRecords({ TOPENG: store })).json()) as History;
    assert.equal(block, savedHistory.block + 40_000);
    assert.equal((JSON.parse((await store.get("history")) ?? "{}") as History).block, block);
  } finally {
    globalThis.fetch = signerFetch;
  }
});
