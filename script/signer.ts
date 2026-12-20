/**
 * The create signature OpenFourCore asks for, for a Registry you forked yourself.
 * It only signs free, presale-less launches of the Topeng preset.
 */
import { decodeAbiParameters, isAddress, parseAbiParameters, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { createDigest } from "../web/src/lib/openfour.ts";

const headParams = parseAbiParameters(
  "(uint256 requestId, uint256 presetId, uint256 validTimestamp, uint256 createFee, uint256 presaleQuote)",
);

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

export async function signCreate(request: SignRequest, key: Hex, chainId: number, presetId: bigint): Promise<Hex> {
  // The struct is dynamic, so the encoding starts with a 32-byte offset to it. Core follows that
  // offset, so any other value would let it read a different struct from the one checked here.
  if (BigInt(request.createArgs.slice(0, 66)) !== 32n) throw new Error("unexpected createArgs layout");
  const [head] = decodeAbiParameters(headParams, `0x${request.createArgs.slice(66)}`);
  if (head.presetId !== presetId || head.createFee !== 0n || head.presaleQuote !== 0n) {
    throw new Error("only free Topeng launches without a presale are signed");
  }
  return privateKeyToAccount(key).signMessage({
    message: { raw: createDigest(chainId, request.creator, request.createArgs) },
  });
}
