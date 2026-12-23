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
  demoKey?: string;
}

export async function loadDeployment(): Promise<Deployment | null> {
  const response = await fetch("./deployment.json", { cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null;
  return (await response.json()) as Deployment | null;
}

export const isLocal = (deployment: Deployment) => new URL(deployment.rpcUrl).hostname === "127.0.0.1";
