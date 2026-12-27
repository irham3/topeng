/** The zero-knowledge proof. Heavy (WASM), so the web app loads it only when needed. */
import { Barretenberg, UltraHonkBackend } from "@aztec/bb.js";
import { Noir, type CompiledCircuit } from "@noir-lang/noir_js";

import circuit from "./circuit.json" with { type: "json" };

// JSON imports widen string literals such as visibility, so the type has to be restated.
const compiled = circuit as CompiledCircuit;
import { orStop } from "../plain.ts";
import { innerOf, leafOf, nullifierOf, pathOf } from "./record.ts";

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
  /** The proof checked again against the public inputs, in this process. */
  verified: boolean;
}

export async function proveRecord(request: ProveRequest, signal = new AbortController().signal): Promise<RecordProof> {
  const { secret, tier, leaves, nextSecret, token } = request;
  const index = leaves.indexOf(leafOf(innerOf(secret), tier));
  if (index < 0) throw new Error("No record with this key and tier in the tree.");

  const { root, siblings, indexBits } = pathOf(leaves, index);
  const nullifier = nullifierOf(secret);
  const nextInner = innerOf(nextSecret);
  const hex = (n: bigint) => `0x${n.toString(16)}`;

  const noir = new Noir(compiled);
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
    const backend = new UltraHonkBackend(compiled.bytecode, api);
    const proofData = await orStop(signal, backend.generateProof(witness, { verifierTarget: "evm" }));
    const verified = await orStop(signal, backend.verifyProof(proofData, { verifierTarget: "evm" }));
    const { proof } = proofData;
    const bytes = Array.from(proof, (b) => b.toString(16).padStart(2, "0")).join("");
    return { proof: `0x${bytes}`, root, nullifier, nextInner, verified };
  } finally {
    // Also what stops the workers when the time is up.
    await api.destroy();
  }
}
