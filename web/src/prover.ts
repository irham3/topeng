/** The prover, with a time limit and words for when it fails. */
import type { ProveRequest, RecordProof } from "./lib/prove.ts";
import { orStop, Plain } from "./plain.ts";

/** A slow phone needs about a minute. */
const LIMIT = 180_000;

export async function makeProof(request: ProveRequest): Promise<RecordProof> {
  const signal = AbortSignal.timeout(LIMIT);
  try {
    const { proveRecord } = await orStop(signal, import("./lib/prove.ts"));
    const proof = await orStop(signal, proveRecord(request, signal));
    if (!proof.verified) throw new Error("the proof did not verify");
    return proof;
  } catch (cause) {
    console.error(cause);
    throw new Plain(
      signal.aborted
        ? "The proof took longer than 3 minutes, so it was stopped. Close other tabs, or use a desktop browser"
        : "This browser could not make the proof. Check your connection, close other tabs, or use a desktop browser",
      { cause },
    );
  }
}
