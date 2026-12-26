/**
 * Opens launches from visitors' own wallets on the hosted page. The owner runs it once.
 *
 *   npm run signer:setup -- --check   looks, changes nothing
 *   npm run signer:setup
 *
 * It makes a new key that holds no funds, hands it to Cloudflare as a secret without showing or saving it,
 * and has the contracts accept it. DEPLOYER_PRIVATE_KEY in .env pays for that one testnet transaction.
 * Running it again replaces the key.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

import { createPublicClient, createWalletClient, formatEther, http, isHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

import { bscTestnet } from "../web/src/lib/chain-config.ts";
import { coreAbi } from "../web/src/lib/openfour.ts";
import { publicDeployment } from "../web/src/lib/public.ts";

const PROJECT = "topeng-app";
const STORE = "topeng";
const CONFIG = "wrangler.toml";
const checkOnly = process.argv.includes("--check");

/** The deployer key stays in this process. */
const { DEPLOYER_PRIVATE_KEY: deployerKey, ...env } = process.env;

function wrangler(args: string[], input?: string): string {
  return execFileSync("npx", ["--yes", "wrangler@4", ...args], { encoding: "utf8", input, env, stdio: ["pipe", "pipe", "inherit"] });
}

/** The id of the KV namespace, if the account has one. */
function storeId(): string | undefined {
  const list = JSON.parse(wrangler(["kv", "namespace", "list"])) as { id: string; title: string }[];
  return list.find(({ title }) => title === STORE)?.id;
}

if (!isHex(deployerKey) || deployerKey.length !== 66) throw new Error("Set DEPLOYER_PRIVATE_KEY in .env: the key that ran `npm run testnet`.");
const transport = http(process.env.BSC_TESTNET_RPC);
const client = createPublicClient({ chain: bscTestnet, transport });
const owner = privateKeyToAccount(deployerKey);
const signer = generatePrivateKey();
const { address } = privateKeyToAccount(signer);
const call = { address: publicDeployment.core, abi: coreAbi, functionName: "setSigner", args: [address], account: owner } as const;

if ((await client.getChainId()) !== bscTestnet.id) throw new Error("The RPC is not BSC testnet.");
await client.simulateContract(call).catch(() => {
  throw new Error(`${owner.address} may not change the signer of ${publicDeployment.core}.`);
});
const [gas, gasPrice, balance] = await Promise.all([client.estimateContractGas(call), client.getGasPrice(), client.getBalance({ address: owner.address })]);
if (balance < gas * gasPrice) throw new Error(`${owner.address} needs ${formatEther(gas * gasPrice)} tBNB for one transaction.`);
console.log(`Contracts: ready. One transaction for about ${formatEther(gas * gasPrice)} tBNB.`);

const found = storeId();
console.log(`Cloudflare: signed in. Store "${STORE}" ${found ? "exists" : "will be created"}.`);
if (checkOnly) {
  console.log("Nothing was changed.");
  process.exit(0);
}

if (!found) wrangler(["kv", "namespace", "create", STORE]);
const id = found ?? storeId();
if (!id) throw new Error("Cloudflare did not list the new store. Run this again.");
if (!readFileSync(CONFIG, "utf8").includes(id)) appendFileSync(CONFIG, `\n[[kv_namespaces]]\nbinding = "TOPENG"\nid = "${id}"\n`);

wrangler(["pages", "secret", "put", "SIGNER_KEY", "--project-name", PROJECT], signer);
const hash = await createWalletClient({ account: owner, chain: bscTestnet, transport }).writeContract(call);
const { status } = await client.waitForTransactionReceipt({ hash });
if (status !== "success") throw new Error(`The contracts did not take the new signer: ${hash}`);

console.log(`
Done. The contracts accept ${address}, and only Cloudflare holds its key.
Launches open with the next deployment:

  npm run build
  npx wrangler@4 pages deploy --branch main

Commit ${CONFIG} too. The store id in it is not a secret.`);
