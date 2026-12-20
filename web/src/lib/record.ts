/**
 * The record tree and proof, shared by the web app and the test prover.
 * Hashes must match `circuits/src/main.nr` and `TopengRegistry.sol`.
 */
import { Barretenberg, UltraHonkBackend } from "@aztec/bb.js";
import { Noir, type CompiledCircuit } from "@noir-lang/noir_js";
import { poseidon1, poseidon2 } from "poseidon-lite";

import circuit from "./circuit.json" with { type: "json" };

export const DEPTH = 16;
const NULLIFIER_DOMAIN = 0x746f70656e672e6e756c6c6966696572n;
const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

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

export interface ProveRequest {
  secret: bigint;
  tier: bigint;
  /** Every `RecordAdded` leaf, in index order. */
  leaves: readonly bigint[];
  /** Secret of the record the registry will mint when this launch settles. */
  nextSecret: bigint;
  token: `0x${string}`;
}

export interface RecordProof {
  proof: `0x${string}`;
  root: bigint;
  nullifier: bigint;
  nextInner: bigint;
}

export async function proveRecord(request: ProveRequest): Promise<RecordProof> {
  const { secret, tier, leaves, nextSecret, token } = request;
  const index = leaves.indexOf(leafOf(innerOf(secret), tier));
  if (index < 0) throw new Error("No record with this key and tier in the tree.");

  const { root, siblings, indexBits } = pathOf(leaves, index);
  const nullifier = nullifierOf(secret);
  const nextInner = innerOf(nextSecret);
  const hex = (n: bigint) => `0x${n.toString(16)}`;

  const noir = new Noir(circuit as CompiledCircuit);
  const { witness } = await noir.execute({
    secret: hex(secret),
    index_bits: indexBits,
    siblings: siblings.map(hex),
    root: hex(root),
    nullifier: hex(nullifier),
    tier: hex(tier),
    next_inner: hex(nextInner),
    token,
  });

  const api = await Barretenberg.new();
  try {
    const backend = new UltraHonkBackend(circuit.bytecode, api);
    const { proof } = await backend.generateProof(witness, { verifierTarget: "evm" });
    const bytes = Array.from(proof, (b) => b.toString(16).padStart(2, "0")).join("");
    return { proof: `0x${bytes}`, root, nullifier, nextInner };
  } finally {
    await api.destroy();
  }
}
