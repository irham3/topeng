/**
 * The create signature OpenFourCore asks for, for a Registry you forked yourself.
 * It only signs createArgs identical to what the web app builds, apart from name, symbol and ids.
 */
import { decodeAbiParameters, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { createArgsParams, createDigest, encodeCreateArgs } from "../web/src/lib/openfour.ts";

/** How far ahead a signature may stay usable, in seconds. The web app asks for one hour. */
const MAX_VALIDITY = 7_200n;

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
