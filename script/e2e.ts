/**
 * The whole flow on the local fork, through the same code the page uses: launch, proof, buy, settle.
 * Run after `npm run chain` and `npm run demo`. Writes the recorded run to the path given as argument.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { createPublicClient, decodeFunctionData, http, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

import { createChain, localWallets } from "../web/src/chain.ts";
import type { Deployment } from "../web/src/deployment.ts";
import { coreAbi, createDigest, recordsAbi } from "../web/src/lib/openfour.ts";
import { proveRecord } from "../web/src/lib/prove.ts";
import { innerOf, newSecret } from "../web/src/lib/record.ts";

const DEPLOYMENT = "web/public/deployment.json";
const deployment = existsSync(DEPLOYMENT) ? (JSON.parse(readFileSync(DEPLOYMENT, "utf8")) as Deployment) : undefined;
if (!deployment?.demoKey) {
  console.error("Run `npm run demo` first.");
  process.exit(1);
}
const client = createPublicClient({ transport: http(deployment.rpcUrl) });
const signer = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 9 });

// Stands in for `/api/sign`, which `vite dev` serves with the same key.
globalThis.fetch = new Proxy(globalThis.fetch, {
  async apply(target, self, args: Parameters<typeof fetch>) {
    if (args[0] !== "/api/sign") return Reflect.apply(target, self, args) as Promise<Response>;
    const { creator, createArgs } = JSON.parse(String(args[1]?.body)) as { creator: Hex; createArgs: Hex };
    const signature = await signer.signMessage({
      message: { raw: createDigest(deployment.chainId, creator, createArgs) },
    });
    return Response.json({ signature });
  },
});

const abi = [...coreAbi, ...recordsAbi];
const chain = createChain(deployment);
const [creator, second, third] = localWallets();
const firstBlock = await client.getBlockNumber();

async function refused(what: string, action: Promise<unknown>, reason: string) {
  const message = await action.then(
    () => "",
    (error: unknown) => String(error),
  );
  if (!message) throw new Error(`${what}: expected a refusal`);
  if (!message.includes(reason)) throw new Error(`${what}: refused for another reason\n${message}`);
  console.log(`refused: ${what} (${reason})`);
  return { what, reason };
}

async function prove(secret: bigint, tier: number, nextSecret: bigint, token: Hex) {
  const leaves = (await chain.leaves()).map((record) => record.leaf);
  const started = performance.now();
  const proof = await proveRecord({ secret, tier: BigInt(tier), leaves, nextSecret, token });
  if (!proof.verified) throw new Error("The proof did not verify.");
  return { proof, seconds: (performance.now() - started) / 1000 };
}

const secret = BigInt(deployment.demoKey);
const nextSecret = newSecret();
const unusedBefore = await chain.unused(1);
async function create(wallet: typeof creator, name: string, symbol: string) {
  const prepared = await chain.prepareToken(wallet, name, symbol);
  await chain.createToken(wallet, prepared);
  return prepared.token;
}

const token = await create(creator, "Arjuna", "ARJ");
// OpenFour reports the module's refusal as a budget that cannot be spent. The same buy passes after attach.
const refusals = [await refused("buy before attach", chain.buy(second, token), "CoreErrBudgetNotExecutable")];

const { proof, seconds } = await prove(secret, 1, nextSecret, token);
await chain.attachProven(creator, token, 1, proof);
await chain.buy(second, token);
const sold = await chain.launch(token);
await chain.settle(second, token);
const settled = await chain.launch(token);
const [won] = await chain.held([nextSecret]);
if (!sold.graduated || !settled.settled || won?.tier !== 2) throw new Error("The launch did not earn tier 2.");
if ((await chain.held([secret])).length) throw new Error("The used record is still unused.");

const later = await create(third, "Srikandi", "SRI");
const reuse = await prove(secret, 1, newSecret(), later);
refusals.push(await refused("use the same record twice", chain.attachProven(third, later, 1, reuse.proof), "NullifierSpent"));
const alone = await prove(nextSecret, 2, newSecret(), later);
refusals.push(await refused("show a tier with one record", chain.attachProven(third, later, 2, alone.proof), "SetTooSmall"));

const transactions = [];
for (let number = firstBlock + 1n; number <= (await client.getBlockNumber()); number++) {
  const block = await client.getBlock({ blockNumber: number, includeTransactions: true });
  for (const tx of block.transactions) {
    const receipt = await client.getTransactionReceipt({ hash: tx.hash });
    let call = tx.input.slice(0, 10);
    try {
      call = decodeFunctionData({ abi, data: tx.input }).functionName;
    } catch {
      // A WBNB call: the selector is enough.
    }
    transactions.push({ call, hash: tx.hash, from: tx.from, gas: Number(receipt.gasUsed), status: receipt.status });
  }
}

const run = {
  chainId: deployment.chainId,
  forkedAt: Number(firstBlock),
  records: deployment.records,
  token,
  creator: creator.address,
  unusedTier1: { before: unusedBefore, after: await chain.unused(1) },
  proof: {
    seconds: Number(seconds.toFixed(1)),
    bytes: (proof.proof.length - 2) / 2,
    root: `0x${proof.root.toString(16)}`,
    nullifier: `0x${proof.nullifier.toString(16)}`,
    nextInner: `0x${innerOf(nextSecret).toString(16)}`,
  },
  earnedTier: won.tier,
  refusals,
  transactions,
};
const out = process.argv[2];
if (out) writeFileSync(out, `${JSON.stringify(run, null, 2)}\n`);
console.table(transactions.map(({ call, gas, status }) => ({ call, gas, status })));
console.log(`Launched, proved in ${run.proof.seconds} s, sold out, settled. Earned tier ${run.earnedTier}.`);
