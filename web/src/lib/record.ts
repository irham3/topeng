/**
 * The record tree, shared by the web app and the test scripts.
 * Hashes must match `circuits/src/main.nr` and `TopengRegistry.sol`.
 */
import { poseidon1, poseidon2 } from "poseidon-lite";

export const DEPTH = 16;
const NULLIFIER_DOMAIN = 0x746f70656e672e6e756c6c6966696572n;
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export const innerOf = (secret: bigint): bigint => poseidon1([secret]);
export const leafOf = (inner: bigint, tier: bigint): bigint => poseidon2([inner, tier]);
export const nullifierOf = (secret: bigint): bigint => poseidon2([secret, NULLIFIER_DOMAIN]);

/** A record's only key. Losing it loses the record. */
export function newSecret(): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const value = bytes.reduce((n, b) => (n << 8n) | BigInt(b), 0n);
  return value % FIELD;
}

export interface MerklePath {
  root: bigint;
  siblings: bigint[];
  indexBits: boolean[];
}

/** What the registry's `root` should be for these leaves. */
export const rootOf = (leaves: readonly bigint[]): bigint => pathOf(leaves.length ? leaves : [0n], 0).root;

/** Path of `leaves[index]` in the depth-16 tree, empty leaves being zero. */
export function pathOf(leaves: readonly bigint[], index: number): MerklePath {
  if (index < 0 || index >= leaves.length) throw new RangeError("leaf index out of range");
  const siblings: bigint[] = [];
  const indexBits: boolean[] = [];
  let level = [...leaves];
  let zero = 0n;
  let position = index;
  for (let depth = 0; depth < DEPTH; depth++) {
    indexBits.push((position & 1) === 1);
    siblings.push(level[position ^ 1] ?? zero);
    const next: bigint[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(poseidon2([level[i], level[i + 1] ?? zero]));
    level = next;
    zero = poseidon2([zero, zero]);
    position >>= 1;
  }
  return { root: level[0], siblings, indexBits };
}
