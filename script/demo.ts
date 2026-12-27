/**
 * Local simulation: adds Topeng to the OpenFour contracts on a fork of BSC testnet and seeds
 * three graduated launches. Start the fork first (`npm run chain`).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, parseEther, type Address } from "viem";
import { mnemonicToAccount } from "viem/accounts";

import { bscTestnet } from "../web/src/lib/chain-config.ts";
import { coreAbi, createDigest, encodeCreateArgs, recordsAbi, wbnbAbi } from "../web/src/lib/openfour.ts";
import { innerOf, newSecret } from "../web/src/lib/record.ts";

const RPC = "http://127.0.0.1:8545";
const CORE = "0xd6DAC7815A3B007822E0829bcDB3f193041285Db";
const REGISTRY = "0xE5014c0616e528B0ABF7CC120A58032c1FbE7060";
const OPENFOUR_OWNER = "0xCcFC8E153bd979C0373B5C818aF191b2Bfc9fA14";
const OUT = "web/public/deployment.json";
const MNEMONIC = "test test test test test test test test test test test junk";

const transport = http(RPC, { timeout: 120_000 });
const client = createPublicClient({ chain: bscTestnet, transport });
const node = createTestClient({ mode: "anvil", chain: bscTestnet, transport });
const account = (addressIndex: number) => mnemonicToAccount(MNEMONIC, { addressIndex });
const wallet = (addressIndex: number) => createWalletClient({ account: account(addressIndex), chain: bscTestnet, transport });
const signer = account(9);

async function mined(hash: Promise<`0x${string}`>) {
  const receipt = await client.waitForTransactionReceipt({ hash: await hash });
  if (receipt.status !== "success") throw new Error(`transaction ${receipt.transactionHash} reverted`);
}

async function addPreset() {
  await node.impersonateAccount({ address: OPENFOUR_OWNER });
  await node.setBalance({ address: OPENFOUR_OWNER, value: parseEther("100") });
  const owner = createWalletClient({ account: OPENFOUR_OWNER, chain: bscTestnet, transport });
  await mined(
    owner.writeContract({
      address: CORE,
      abi: parseAbi(["function setSigner(address)"]),
      functionName: "setSigner",
      args: [signer.address],
    }),
  );
  mkdirSync("web/public", { recursive: true });
  execFileSync(
    "forge",
    ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--broadcast", "--unlocked", "--sender", OPENFOUR_OWNER, "--slow"],
    {
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, OPENFOUR_REGISTRY: REGISTRY, OPENFOUR_CORE: CORE, OUT, PUBLIC_RPC: RPC },
    },
  );
}

async function graduate(index: number, deployment: Deployment, name: string): Promise<bigint> {
  const creator = wallet(index);
  const buyer = wallet(8);
  const createArgs = encodeCreateArgs({
    presetId: BigInt(deployment.presetId),
    requestId: BigInt(Date.now()) * 10n + BigInt(index),
    validUntil: (await client.getBlock()).timestamp + 3600n,
    name,
    symbol: name.toUpperCase(),
    raiseAmount: BigInt(deployment.minRaise),
    wbnb: deployment.wbnb,
  });
  const signature = await signer.signMessage({
    message: { raw: createDigest(bscTestnet.id, creator.account.address, createArgs) },
  });
  const { result: token, request } = await client.simulateContract({
    account: creator.account,
    address: CORE,
    abi: coreAbi,
    functionName: "createToken",
    args: [createArgs, signature],
  });
  await mined(creator.writeContract(request));

  const secret = newSecret();
  const records = { address: deployment.records, abi: recordsAbi } as const;
  await mined(creator.writeContract({ ...records, functionName: "attachFresh", args: [token, innerOf(secret)] }));
  await mined(
    buyer.writeContract({
      address: CORE,
      abi: coreAbi,
      functionName: "buyByBudget",
      args: [token, parseEther("2"), 0n, 0n, "0x"],
    }),
  );
  await mined(buyer.writeContract({ ...records, functionName: "settle", args: [token] }));
  return secret;
}

interface Deployment {
  records: Address;
  wbnb: Address;
  presetId: number;
  minRaise: number | string;
}

await client.getChainId().catch(() => {
  console.error(`No fork answers at ${RPC}. Start it with \`npm run chain\` in another terminal.`);
  process.exit(1);
});
console.log("Adding the Topeng preset to the forked OpenFour set…");
await addPreset();
const deployment = JSON.parse(readFileSync(OUT, "utf8")) as Deployment;

const buyer = wallet(8);
await mined(
  buyer.writeContract({ address: deployment.wbnb, abi: wbnbAbi, functionName: "deposit", value: parseEther("50") }),
);
await mined(
  buyer.writeContract({
    address: deployment.wbnb,
    abi: wbnbAbi,
    functionName: "approve",
    args: [CORE, parseEther("50")],
  }),
);

let demoKey = 0n;
for (const [index, name] of [[1, "Barong"], [2, "Rangda"], [3, "Gecul"]] as const) {
  console.log(`Seeding a graduated launch: ${name}`);
  const secret = await graduate(index, deployment, name);
  if (index === 1) demoKey = secret;
}
// Demo only: the record of the first seeded creator, so the walkthrough can use it at once.
writeFileSync(OUT, JSON.stringify({ ...deployment, demoKey: demoKey.toString() }, null, 2) + "\n");
console.log(`Ready. ${OUT} written. Run \`npm run dev\`.`);
