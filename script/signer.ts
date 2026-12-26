/**
 * The create signature OpenFourCore asks for, for a Registry you forked yourself.
 * It only signs createArgs identical to what the web app builds, apart from name, symbol and ids.
 */
import { decodeAbiParameters, isAddress, keccak256, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { coreAbi, createArgsParams, createDigest, encodeCreateArgs } from "../web/src/lib/openfour.ts";
import { publicDeployment } from "../web/src/lib/public.ts";
import { chainClient, type HostEnv, type Store } from "./host.ts";

/** How far ahead a signature may stay usable, in seconds. The web app asks for one hour. */
const MAX_VALIDITY = 7_200n;
export const MAX_BODY = 8_192;

export interface SignPolicy {
  presetId: bigint;
  wbnb: Address;
  raiseAmount: bigint;
}

export interface SignRequest {
  creator: Address;
  createArgs: Hex;
}

export function parseSignRequest(body: unknown): SignRequest {
  const { creator, createArgs } = (body ?? {}) as Partial<Record<keyof SignRequest, unknown>>;
  if (typeof creator !== "string" || !isAddress(creator)) throw new Error("bad creator");
  if (typeof createArgs !== "string" || !/^0x[0-9a-fA-F]{64,4000}$/.test(createArgs)) throw new Error("bad createArgs");
  return { creator, createArgs: createArgs as Hex };
}

/** Rebuild the launch from the few free fields; anything else that differs is refused. */
function checkLaunch(createArgs: Hex, policy: SignPolicy): void {
  const [args] = decodeAbiParameters(createArgsParams, createArgs);
  const { name, symbol } = args.initParams;
  if (name.length > 32 || symbol.length > 10) throw new Error("name or symbol too long");
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (args.validTimestamp > now + MAX_VALIDITY) throw new Error("validity window too long");
  const expected = encodeCreateArgs({ ...policy, requestId: args.requestId, validUntil: args.validTimestamp, name, symbol });
  if (createArgs.toLowerCase() !== expected.toLowerCase()) {
    throw new Error("only free Topeng launches without a presale are signed");
  }
}

export async function signCreate(request: SignRequest, key: Hex, chainId: number, policy: SignPolicy): Promise<Hex> {
  checkLaunch(request.createArgs, policy);
  return privateKeyToAccount(key).signMessage({
    message: { raw: createDigest(chainId, request.creator, request.createArgs) },
  });
}

/** Signatures per hour. A creator may need a few tries, and people can share an address. */
const PER_WALLET = 6;
const PER_NETWORK = 20;
const HOUR = 3_600;

class TooMany extends Error {}

/** One home or phone line gets a whole /64 of IPv6 addresses, so those count as one network. */
function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const start = head.split(":").filter(Boolean);
  const end = tail?.split(":").filter(Boolean) ?? [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(zeros).fill("0"), ...end];
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}

/**
 * Nobody proves that a wallet is theirs here, so its limit counts per network: a stranger cannot use it up.
 * Counters are keyed hashes that change every hour. KV has no atomic add, so a burst can pass a little over
 * the limit. A signature moves no money.
 */
async function limitUse(store: Store, creator: Address, ip: string, key: Hex): Promise<void> {
  const hour = Math.floor(Date.now() / 1000 / HOUR);
  const network = networkOf(ip);
  const counter = (what: string) => `use:${hour}:${keccak256(toHex(`${key}:${hour}:${what}`))}`;
  const limits = [
    { name: counter(network), limit: PER_NETWORK },
    { name: counter(`${network}:${creator.toLowerCase()}`), limit: PER_WALLET },
  ];
  const used = await Promise.all(limits.map(async ({ name }) => Number(await store.get(name))));
  if (limits.some(({ limit }, i) => used[i]! >= limit)) throw new TooMany("too many launches in the last hour, try again later");
  await Promise.all(limits.map(({ name }, i) => store.put(name, String(used[i]! + 1), { expirationTtl: 2 * HOUR })));
}

const isKey = (key: string | undefined): key is Hex => /^0x[0-9a-fA-F]{64}$/.test(key ?? "");
const NO_STORE = { headers: { "cache-control": "no-store" } };
/** A visitor's page asks first, so "not set up yet" is an answer there. Asking for a signature anyway is an error. */
const closed = ({ method }: Request, reason: string) =>
  method === "GET" ? Response.json({ ready: false, reason }, NO_STORE) : new Response(reason, { status: 503 });

/** Set once the contracts confirmed the key, so later requests skip that read. */
let confirmed: string | undefined;

/** The core accepts creates from one signer only. A key it does not know would fail every launch. */
async function acceptedByCore(env: HostEnv, key: Hex): Promise<boolean> {
  const { address } = privateKeyToAccount(key);
  if (confirmed === address) return true;
  const signer = await chainClient(env).readContract({ address: publicDeployment.core, abi: coreAbi, functionName: "signer" });
  if (signer !== address) return false;
  confirmed = address;
  return true;
}

/** GET /api/sign says whether launches are open. POST signs one create. */
export async function answerSign(request: Request, env: HostEnv): Promise<Response> {
  const { SIGNER_KEY: key, TOPENG: store } = env;
  if (!isKey(key) || !store) return closed(request, "signer is not configured");
  try {
    if (!(await acceptedByCore(env, key))) return closed(request, "the contracts do not accept this signer yet");
  } catch {
    return new Response("the chain could not be read", { status: 503 });
  }
  if (request.method === "GET") return Response.json({ ready: true }, NO_STORE);
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new Error("application/json only");
    const text = await request.text();
    if (text.length > MAX_BODY) throw new Error("body too large");
    const body = parseSignRequest(JSON.parse(text));
    const { chainId, presetId, wbnb, minRaise } = publicDeployment;
    const policy = { presetId: BigInt(presetId), wbnb, raiseAmount: BigInt(minRaise) };
    checkLaunch(body.createArgs, policy);
    await limitUse(store, body.creator, request.headers.get("cf-connecting-ip") ?? "unknown", key);
    return Response.json({ signature: await signCreate(body, key, chainId, policy) });
  } catch (error) {
    if (error instanceof TooMany) return new Response(error.message, { status: 429, headers: { "retry-after": String(HOUR) } });
    return new Response(error instanceof Error ? error.message : "bad request", { status: 400 });
  }
}
