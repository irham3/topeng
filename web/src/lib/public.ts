/** The contracts of our public run, as a deployment the page and the hosted functions can use. */
import { parseEther, type Address } from "viem";

import snapshot from "../../../testnet/records.json" with { type: "json" };
import run from "../../../testnet/run.json" with { type: "json" };
import type { Deployment } from "../deployment.ts";
import { bscTestnet } from "./chain-config.ts";
import type { History } from "./history.ts";

const { contracts } = run;

export const publicDeployment: Deployment = {
  chainId: run.chainId,
  rpcUrl: bscTestnet.rpcUrls.default.http[0],
  core: contracts.core as Address,
  wbnb: contracts.wbnb as Address,
  records: contracts.records as Address,
  presetId: contracts.presetId,
  minRaise: parseEther(run.minRaise).toString(),
  minSet: contracts.minSet,
  startBlock: contracts.startBlock,
};

/** Every registry event up to its block. `npm run records` moves it forward. */
export const savedHistory = snapshot as History;
