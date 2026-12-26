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
const silence = () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the network did not answer")), 8_000));

const stamp = (step: string) => {
  const { gas, url } = sent(step);
  return `<a href="${url}" target="_blank" rel="noopener">${number(gas)} gas</a>`;
};

export const recorded: Backend = {
  source:
    "Four tokens from our run on BSC testnet, read from the chain just now. We deployed the OpenFour set there ourselves. Open a token to see what its creator showed",
  mode: "Name a token and replay the calls from our testnet run. Nothing is sent and no wallet is needed",

  shelf: async () => ({
    wallets: [
      { value: "fresh", label: "New wallet", note: short(run.provenLaunch.creator) },
      { value: "old", label: "Old wallet", note: "Example, 3 launches on it" },
    ],
    records: [
      { value: "0", label: "Tier 1", note: "One launch sold out" },
      { value: "none", label: "None", note: "Start a first record" },
      { value: "1", label: "Tier 2", note: "Has 1 of 3 records needed", disabled: true },
    ],
    launches: run.launches.map(({ token, ...rest }) => ({ id: token, url: tokenUrl(token), ...rest })),
    keys: [],
  }),

  async read(token): Promise<Reading> {
    const { lockedFor, ...rest } = await Promise.race([chain.launch(token as Address), silence()]);
    return { ...rest, lock: lockText(lockedFor) };
  },

  async launch(order, report) {
    const details =
      order.record === "none"
        ? [stamp("Barong: create"), "Kept in your browser", stamp("Barong: attach a new record")]
        : [stamp("Arjuna: create"), `${number(run.proof.bytes)} bytes`, stamp("Arjuna: attach the proof")];
    for (const [i, detail] of details.entries()) {
      report(i as 0 | 1 | 2, "now", "Working");
      await new Promise((resolve) => setTimeout(resolve, calm ? 0 : 750));
      report(i as 0 | 1 | 2, "done", detail);
    }
    return {
      id: run.provenLaunch.token,
      closing: `${order.name} would now be open for buyers. This was a replay, so nothing was sent`,
    };
  },
};
