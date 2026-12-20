/**
 * Proof for the Foundry tests (vm.ffi):
 *   node script/prove.ts <secret> <tier> <nextSecret> <token> <leaf,leaf,...>
 * Prints abi.encode(bytes proof, uint256 root, uint256 nullifier, uint256 nextInner).
 */
import { encodeAbiParameters, getAddress, parseAbiParameters } from "viem";

import { proveRecord } from "../web/src/lib/record.ts";

const [secret, tier, nextSecret, token, leaves] = process.argv.slice(2);
if (!leaves) throw new Error("usage: prove.ts <secret> <tier> <nextSecret> <token> <leaves>");

// bb.js logs to stdout, which vm.ffi reads as the result.
console.log = () => {};

const out = await proveRecord({
  secret: BigInt(secret),
  tier: BigInt(tier),
  nextSecret: BigInt(nextSecret),
  token: getAddress(token),
  leaves: leaves.split(",").map(BigInt),
});

process.stdout.write(
  encodeAbiParameters(parseAbiParameters("bytes, uint256, uint256, uint256"), [
    out.proof,
    out.root,
    out.nullifier,
    out.nextInner,
  ]),
);
process.exit(0);
