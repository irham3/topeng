/** Which contracts this copy of the page talks to, if any. */
import type { Address } from "viem";

export interface Deployment {
  chainId: number;
  rpcUrl: string;
  core: Address;
  wbnb: Address;
  records: Address;
  presetId: number;
  minRaise: number | string;
  minSet: number;
  startBlock: number;
  /** Written by `npm run demo` for a local fork, together with public test wallets. */
  demoKey?: string;
}

const HOST_LIMIT = 8_000;

/** A copy that ran `npm run demo` has a file. The hosted copy uses our public contracts once its signer is ready. */
export async function loadDeployment(): Promise<Deployment | null> {
  const file = await fetch("./deployment.json", { cache: "no-store", signal: AbortSignal.timeout(HOST_LIMIT) });
  if (file.ok && file.headers.get("content-type")?.includes("json")) {
    const deployment = (await file.json()) as Deployment | null;
    if (deployment) return deployment;
  }
  const signer = await fetch("/api/sign", { signal: AbortSignal.timeout(HOST_LIMIT) }).catch((error: unknown) => {
    console.warn("The signer did not answer, so launches stay closed", error);
    return undefined;
  });
  if (!signer?.ok || !signer.headers.get("content-type")?.includes("json")) return null;
  const { ready } = (await signer.json()) as { ready: boolean };
  return ready ? (await import("./lib/public.ts")).publicDeployment : null;
}

export const isLocal = (deployment: Deployment) => deployment.demoKey !== undefined;
