/** What the hosted functions share: the settings they need and the chain they read. */
import { createPublicClient, http } from "viem";

import { bscTestnet } from "../web/src/lib/chain-config.ts";

/** The part of a Cloudflare KV namespace these functions use. */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface HostEnv {
  /** Private key of the create signer. It holds no funds and owns nothing. */
  SIGNER_KEY?: string;
  TOPENG?: Store;
  /** Set only to test against a fork. */
  RPC_URL?: string;
}

export const chainClient = (env: HostEnv, retryCount = 3) =>
  createPublicClient({ chain: bscTestnet, transport: http(env.RPC_URL, { retryCount }) });
