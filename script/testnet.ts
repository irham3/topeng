/**
 * One full public run from one funded key: our own OpenFour set, Topeng on it, three sold-out launches,
 * a proof checked on chain, a fourth sold-out launch, and three refusals that stay on chain as failed
 * transactions.
 *
 *   npm run testnet:rehearse   the same code on a private fork, with a wallet that holds only BUDGET
 *   npm run testnet            BSC testnet, from DEPLOYER_PRIVATE_KEY in .env
 *
 * A run that stops continues where it was: every hash is saved before the script waits for it.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  encodeFunctionData,
  formatEther,
  http,
  isHex,
  keccak256,
  parseAbi,
  parseEther,
  parseEventLogs,
  parseGwei,
  toHex,
  type Address,
  type Hex,
  type PrivateKeyAccount,
  type TransactionReceipt,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

import { createChain } from "../web/src/chain.ts";
import { bscTestnet } from "../web/src/lib/chain-config.ts";
import { coreAbi, createDigest, encodeCreateArgs, recordsAbi, wbnbAbi } from "../web/src/lib/openfour.ts";
import { proveRecord, type RecordProof } from "../web/src/lib/prove.ts";
import { innerOf } from "../web/src/lib/record.ts";

const PUBLIC_RPC = process.env.BSC_TESTNET_RPC || "https://bsc-testnet.publicnode.com";
const FORK_PORT = 8546;
/** Raise of every launch. The bonding curve accepts it, and four of them sell out in this run. */
const RAISE = parseEther("0.00001");
/** Offered per buy. The curve takes about 0.985 of the raise, but does not sell out on an offer of exactly the raise. */
const OFFER = RAISE * 2n;
const GAS_PRICE = parseGwei(process.env.GAS_PRICE_GWEI || "0.1");
/** Gas for a creator wallet: one create and one attach, with room for estimates. */
const FRESH_GAS = 3_450_000n;
const PROVEN_GAS = 4_300_000n;
const REFUSED_GAS = 700_000n;
/** Four raises are spent. The fifth keeps the balance above the last offer. */
const PURSE = RAISE * 5n;
/** What the rehearsal wallet starts with, and what the public run asks for before it sends anything. */
const BUDGET = 55_000_000n * GAS_PRICE + PURSE;
/** poseidon-solidity's published deployment, so the run does not pay for another copy. */
const POSEIDON = "node_modules/poseidon-solidity/PoseidonT3.sol:PoseidonT3:0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93";
const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const createdAbi = parseAbi([
  "event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)",
]);

interface Contracts {
  startBlock: number;
  wbnb: Address;
  presetId: number;
  minSet: number;
  registry: Address;
  feeRouter: Address;
  createDeployer: Address;
  core: Address;
  verifier: Address;
  records: Address;
  tradeModule: Address;
  tokenImplementation: Address;
}

interface Progress {
  deployer: Address;
  startBalance: string;
  steps: Record<string, Hex>;
}

const rehearsal = process.argv.includes("--rehearse");
const dir = rehearsal ? "testnet/rehearsal" : "testnet";
const progressFile = `${dir}/progress.json`;
const contractsFile = `${dir}/contracts.json`;
const broadcastDir = `${dir}/broadcast`;
const rpc = rehearsal ? `http://127.0.0.1:${FORK_PORT}` : PUBLIC_RPC;

const transport = http(rpc, { timeout: 120_000, retryCount: 5 });
const client = createPublicClient({ chain: bscTestnet, transport });
const readJson = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The data a call reverted with. Nodes differ in whether the message repeats it, so read the field. */
function revertOf(error: unknown): string {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ("data" in cause && isHex(cause.data)) return cause.data;
  }
  return String(error);
}

/** A full pool rejects a transaction before it is sent on, so sending it again is safe. */
async function whilePoolFull(send: () => Promise<Hex>): Promise<Hex> {
  for (let tries = 1; ; tries++) {
    try {
      return await send();
    } catch (error) {
      if (tries === 10 || !String(error).includes("txpool is full")) throw error;
      await sleep(15_000);
    }
  }
}

async function startFork(): Promise<() => void> {
  rmSync(dir, { recursive: true, force: true });
  const fork = spawn("anvil", ["--fork-url", PUBLIC_RPC, "--port", String(FORK_PORT), "--accounts", "1", "--silent"], {
    stdio: "ignore",
  });
  for (let i = 0; i < 60; i++) {
    if (fork.exitCode !== null) throw new Error(`anvil stopped. Is port ${FORK_PORT} in use?`);
    if (await client.getChainId().catch(() => 0)) return () => void fork.kill();
    await sleep(500);
  }
  fork.kill();
  throw new Error("the fork did not start");
}

function publicKey(): Hex {
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!isHex(key) || key.length !== 66) throw new Error("Set DEPLOYER_PRIVATE_KEY in .env: 0x and 64 hex digits.");
  return key;
}

/** Launch wallets and record secrets come from the deployer key, so a stopped run needs no other secret. */
const derived = (key: Hex, label: string) => keccak256(`${key}${toHex(`topeng testnet ${label}`).slice(2)}`);

async function play(key: Hex) {
  if ((await client.getChainId()) !== bscTestnet.id) throw new Error(`${rpc} is not BSC testnet.`);
  const deployer = privateKeyToAccount(key);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(progressFile)) {
    const balance = await client.getBalance({ address: deployer.address });
    if (balance < BUDGET) {
      throw new Error(`${deployer.address} holds ${formatEther(balance)} tBNB. The run asks for ${formatEther(BUDGET)}.`);
    }
    writeJson(progressFile, { deployer: deployer.address, startBalance: balance.toString(), steps: {} });
  }
  const progress = readJson<Progress>(progressFile);
  if (progress.deployer !== deployer.address) throw new Error(`${progressFile} belongs to ${progress.deployer}.`);

  const c = deployContracts(key);
  for (const address of [c.registry, c.feeRouter, c.createDeployer, c.core, c.records, c.tradeModule, c.tokenImplementation]) {
    await retried(async () => {
      if (!(await client.getCode({ address }))) throw new Error(`No contract at ${address}.`);
    });
  }
  const receipts: { name: string; receipt: TransactionReceipt }[] = [];

  /** Sends once, and only waits when an earlier run already sent it. */
  async function step(
    name: string,
    account: PrivateKeyAccount,
    call: { to: Address; data?: Hex; value?: bigint; gas?: bigint },
    expected: TransactionReceipt["status"] = "success",
  ): Promise<TransactionReceipt> {
    let hash = progress.steps[name];
    if (!hash) {
      const wallet = createWalletClient({ account, chain: bscTestnet, transport });
      const gas = call.gas ?? (await retried(() => client.estimateGas({ ...call, account })));
      const request = { ...call, gas: call.gas ?? (gas * 105n) / 100n, gasPrice: GAS_PRICE };
      hash = await whilePoolFull(() => wallet.sendTransaction(request));
      progress.steps[name] = hash;
      writeJson(progressFile, progress);
    }
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (receipt.status !== expected) throw new Error(`${name}: ${hash} ended as ${receipt.status}`);
    receipts.push({ name, receipt });
    console.log(`${name.padEnd(34)} ${String(receipt.gasUsed).padStart(9)} gas  ${hash}`);
    return receipt;
  }

  const fund = (name: string, account: PrivateKeyAccount, gas: bigint) =>
    step(`fund ${name}`, deployer, { to: account.address, value: gas * GAS_PRICE });

  async function create(name: string, symbol: string, creator: PrivateKeyAccount): Promise<Address> {
    const createArgs = encodeCreateArgs({
      presetId: BigInt(c.presetId),
      requestId: BigInt(Date.now()) * 1000n,
      validUntil: (await client.getBlock()).timestamp + 3600n,
      name,
      symbol,
      raiseAmount: RAISE,
      wbnb: c.wbnb,
    });
    // On our own set the deployer is the create signer.
    const signature = await deployer.signMessage({
      message: { raw: createDigest(bscTestnet.id, creator.address, createArgs) },
    });
    const data = encodeFunctionData({ abi: coreAbi, functionName: "createToken", args: [createArgs, signature] });
    const { logs } = await step(`${name}: create`, creator, { to: c.core, data });
    const [created] = parseEventLogs({ abi: createdAbi, logs });
    if (!created) throw new Error(`${name}: no TokenCreated event`);
    return created.args.token;
  }

  const buyData = (token: Address) =>
    encodeFunctionData({ abi: coreAbi, functionName: "buyByBudget", args: [token, OFFER, 0n, 0n, "0x"] });
  const provenData = (token: Address, tier: number, p: RecordProof) =>
    encodeFunctionData({
      abi: recordsAbi,
      functionName: "attachProven",
      args: [token, BigInt(tier), p.root, p.nullifier, p.nextInner, p.proof],
    });

  const chain = createChain({ ...c, chainId: bscTestnet.id, rpcUrl: rpc, minRaise: RAISE.toString() });

  async function sellOut(name: string, token: Address) {
    await step(`${name}: buy the whole curve`, deployer, { to: c.core, data: buyData(token) });
    await retried(async () => {
      if (!(await chain.launch(token)).graduated) throw new Error(`${name} did not sell out`);
    });
    const data = encodeFunctionData({ abi: recordsAbi, functionName: "settle", args: [token] });
    await step(`${name}: settle`, deployer, { to: c.records, data });
  }

  const refusals: { what: string; reason: string; hash: Hex }[] = [];
  /** The reason comes from the simulation; the failed transaction is the public trace of it. */
  async function refused(what: string, account: PrivateKeyAccount, to: Address, data: Hex, reason: string) {
    if (!progress.steps[what]) {
      const abi = [...coreAbi, ...recordsAbi];
      const selector = abi.flatMap((item) => (item.type === "error" && item.name === reason ? [item] : []))[0];
      if (!selector) throw new Error(`unknown error ${reason}`);
      const answer = await client.call({ account, to, data }).then(() => "it was accepted", revertOf);
      const signature = `${selector.name}(${selector.inputs.map((input) => input.type).join(",")})`;
      if (!answer.startsWith(keccak256(toHex(signature)).slice(0, 10))) {
        throw new Error(`${what}: expected ${reason}\n${answer}`);
      }
    }
    const { transactionHash } = await step(what, account, { to, data, gas: REFUSED_GAS }, "reverted");
    refusals.push({ what, reason, hash: transactionHash });
  }

  await step("wrap tBNB for the four curves", deployer, {
    to: c.wbnb,
    data: encodeFunctionData({ abi: wbnbAbi, functionName: "deposit" }),
    value: PURSE,
  });
  await step("approve the buys", deployer, {
    to: c.wbnb,
    data: encodeFunctionData({ abi: wbnbAbi, functionName: "approve", args: [c.core, OFFER * 4n] }),
  });

  const launches: { name: string; symbol: string; tier: number; token: Address }[] = [];
  const secrets = ["Barong", "Rangda", "Gecul"].map((name) => ({ name, secret: BigInt(derived(key, `secret ${name}`)) % FIELD }));
  for (const { name, secret } of secrets) {
    const creator = privateKeyToAccount(derived(key, `wallet ${name}`));
    await fund(name, creator, FRESH_GAS);
    const symbol = name.toUpperCase();
    const token = await create(name, symbol, creator);
    launches.push({ name, symbol, tier: 0, token });
    const data = encodeFunctionData({ abi: recordsAbi, functionName: "attachFresh", args: [token, innerOf(secret)] });
    await step(`${name}: attach a new record`, creator, { to: c.records, data });
    await sellOut(name, token);
  }

  const proveFor = async (secret: bigint, tier: bigint, label: string, token: Address) => {
    const expected = tier === 1n ? secrets.length : secrets.length + 1;
    const leaves = await retried(async () => {
      const found = (await chain.leaves()).map((record) => record.leaf);
      if (found.length < expected) throw new Error(`Only ${found.length} of ${expected} records are visible.`);
      return found;
    });
    const nextSecret = BigInt(derived(key, `secret ${label}`)) % FIELD;
    const proof = await proveRecord({ secret, tier, leaves, nextSecret, token });
    if (!proof.verified) throw new Error("The proof did not verify.");
    return { proof, nextSecret };
  };

  // The proven launch comes from a wallet that never launched, and shows one of the three records.
  const shown = secrets[0]!.secret;
  const newcomer = privateKeyToAccount(derived(key, "wallet Arjuna"));
  await fund("Arjuna", newcomer, PROVEN_GAS);
  const arjuna = await create("Arjuna", "ARJ", newcomer);
  await refused("refused: buy before attach", deployer, c.core, buyData(arjuna), "CoreErrBudgetNotExecutable");
  const { proof, nextSecret } = await proveFor(shown, 1n, "Arjuna", arjuna);
  const attached = await step("Arjuna: attach the proof", newcomer, { to: c.records, data: provenData(arjuna, 1, proof) });
  await sellOut("Arjuna", arjuna);
  launches.unshift({ name: "Arjuna", symbol: "ARJ", tier: 1, token: arjuna });
  await retried(async () => {
    const [won] = await chain.held([nextSecret]);
    if (won?.tier !== 2) throw new Error("Arjuna did not earn tier 2.");
  });

  const srikandi = await create("Srikandi", "SRI", deployer);
  const again = await proveFor(shown, 1n, "Srikandi", srikandi);
  await refused("refused: same record twice", deployer, c.records, provenData(srikandi, 1, again.proof), "NullifierSpent");
  const alone = await proveFor(nextSecret, 2n, "Srikandi", srikandi);
  await refused("refused: tier with one record", deployer, c.records, provenData(srikandi, 2, alone.proof), "SetTooSmall");

  const deployed = deployReceipts();
  const gas = [...deployed, ...receipts.map(({ name, receipt }) => ({ name, hash: receipt.transactionHash, gas: Number(receipt.gasUsed) }))];
  const totalGas = gas.reduce((sum, tx) => sum + tx.gas, 0);
  const left = await client.getBalance({ address: deployer.address });
  const run = {
    network: rehearsal ? "private fork of BSC testnet" : "BSC testnet",
    chainId: bscTestnet.id,
    note: "The OpenFour contracts here are our own deployment of OpenFour's published implementations. OpenFour did not deploy, review or register them.",
    deployer: deployer.address,
    contracts: c,
    minRaise: formatEther(RAISE),
    launches,
    provenLaunch: { token: arjuna, creator: newcomer.address, tier: 1, earnedTier: 2 },
    proof: {
      hash: attached.transactionHash,
      nullifier: toHex(proof.nullifier),
      bytes: (proof.proof.length - 2) / 2,
    },
    refusals,
    spend: {
      gas: totalGas,
      gasPriceGwei: Number(GAS_PRICE) / 1e9,
      fees: formatEther(BigInt(totalGas) * GAS_PRICE),
      wrapped: formatEther(PURSE),
      leftDeployer: formatEther(BigInt(progress.startBalance) - left),
    },
    transactions: gas,
  };
  writeJson(`${dir}/run.json`, run);
  console.table(run.spend);
  console.log(`Launched, proved, sold out, settled, refused three times. Written to ${dir}/run.json.`);
}

function deployContracts(key: Hex): Contracts {
  if (!existsSync(contractsFile) || !existsSync(`${broadcastDir}/done`)) {
    const resuming = existsSync(`${broadcastDir}/Testnet.s.sol/${bscTestnet.id}/run-latest.json`);
    // `--resume` runs the script again from a later nonce, so the addresses it writes then are wrong.
    const out = resuming ? `${dir}/ignored.json` : contractsFile;
    execFileSync(
      "forge",
      ["script", "script/Testnet.s.sol", "--rpc-url", rpc, "--broadcast", "--slow", "--legacy", "--with-gas-price", String(GAS_PRICE), "--libraries", POSEIDON, ...(resuming ? ["--resume"] : [])],
      {
        stdio: ["ignore", "ignore", "inherit"],
        env: { ...process.env, DEPLOYER_PRIVATE_KEY: key, MIN_RAISE: RAISE.toString(), OUT: out, FOUNDRY_BROADCAST: broadcastDir },
      },
    );
    writeFileSync(`${broadcastDir}/done`, "");
  }
  return readJson<Contracts>(contractsFile);
}

function deployReceipts() {
  const { transactions, receipts } = readJson<{
    transactions: { hash: Hex; transactionType: string; contractName: string | null }[];
    receipts: { transactionHash: Hex; gasUsed: Hex }[];
  }>(`${broadcastDir}/Testnet.s.sol/${bscTestnet.id}/run-latest.json`);
  return transactions.map((tx) => {
    const receipt = receipts.find((r) => r.transactionHash === tx.hash);
    if (!receipt) throw new Error(`no receipt for ${tx.hash}`);
    const verb = tx.transactionType === "CREATE" ? "deploy" : "configure";
    return { name: `${verb}: ${tx.contractName}`, hash: tx.hash, gas: Number(receipt.gasUsed) };
  });
}

/** A public RPC can answer from a node that has not seen the last block yet. */
async function retried<T>(read: () => Promise<T>): Promise<T> {
  for (let left = 4; ; left--) {
    try {
      return await read();
    } catch (error) {
      if (!left) throw error;
      await sleep(rehearsal ? 100 : 3_000);
    }
  }
}

if (rehearsal) {
  const stop = await startFork();
  try {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    // The one thing the fork gives for free: this new wallet starts with BUDGET, as if someone had funded it.
    await createTestClient({ mode: "anvil", chain: bscTestnet, transport }).setBalance({ address, value: BUDGET });
    await play(key);
  } finally {
    stop();
  }
} else {
  await play(publicKey());
}
process.exit(0);
