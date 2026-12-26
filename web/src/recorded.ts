/** Replays the launch from our public testnet run, and reads its tokens from the chain. Used when the page has no signer to launch with. */
import type { Address } from "viem";
import type { Backend, Reading } from "./backend.ts";
import { createChain } from "./chain.ts";
import { calm } from "./env.ts";
import { bscTestnet } from "./lib/chain-config.ts";
import { run, sent, tokenUrl } from "./testnet-run.ts";
import { lockText, number, short } from "./ui.ts";

const chain = createChain({
  ...run.contracts,
  core: run.contracts.core as Address,
  wbnb: run.contracts.wbnb as Address,
  records: run.contracts.records as Address,
  chainId: run.chainId,
  rpcUrl: bscTestnet.rpcUrls.default.http[0],
  minRaise: run.minRaise,
});

/** The replay must not wait on a node that never answers. */
const silence = () =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the network did not answer")), 8_000));

const stamp = (step: string) => {
  const { gas, hash } = sent(step);
  return `${number(gas)} gas, ${short(hash)}`;
};

export const recorded: Backend = {
  source:
    "The launch below replays our run on public BSC testnet and sends nothing. The tokens under it are read from the chain. We deployed the OpenFour set there ourselves.",

  shelf: async () => ({
    wallets: [
      { value: "fresh", label: `New wallet ${short(run.provenLaunch.creator)}` },
      { value: "old", label: "Example old wallet, 4 launches on it" },
    ],
    records: [
      { value: "0", label: "Tier 1, one curve sold out" },
      { value: "none", label: "None, start a new record" },
      { value: "1", label: "Tier 2, needs 3 records, has 1", disabled: true },
    ],
    launches: run.launches.map(({ token, ...rest }) => ({ id: token, url: tokenUrl(token), ...rest })),
    keys: [],
  }),

  async read(token): Promise<Reading> {
    const { lockedFor, ...rest } = await Promise.race([chain.launch(token as Address), silence()]);
    return { ...rest, lock: lockText(lockedFor) };
  },

  async launch(order, report) {
    const details = [
      stamp("create"),
      order.record === "none" ? "Stays in this browser. Keep a copy" : `${number(run.proof.bytes)} bytes`,
      order.record === "none" ? "Buys open after this call" : stamp("attach the proof"),
    ];
    for (const [i, detail] of details.entries()) {
      report(i as 0 | 1 | 2, "now", "Working");
      await new Promise((resolve) => setTimeout(resolve, calm ? 0 : 750));
      report(i as 0 | 1 | 2, "done", detail);
    }
    return {
      id: run.provenLaunch.token,
      closing: `${order.name} would now be open for buyers. This replays our testnet run, nothing was sent.`,
    };
  },
};
