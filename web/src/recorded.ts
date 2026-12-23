/** Replays one real run of `npm run e2e`. Used when the page has no deployment to talk to. */
import type { Backend } from "./backend.ts";
import { calm } from "./env.ts";
import run from "./run.json" with { type: "json" };
import { number, short } from "./ui.ts";

const sent = (call: string) => {
  const found = run.transactions.find((t) => t.call === call);
  if (!found) throw new Error(`The recorded run has no ${call}`);
  return `${number(found.gas)} gas, ${short(found.hash)}`;
};

const LAUNCHES = [
  { id: "arjuna", name: "Arjuna", symbol: "ARJ", tier: 1 },
  { id: "barong", name: "Barong", symbol: "BARONG", tier: 0 },
  { id: "rangda", name: "Rangda", symbol: "RANGDA", tier: 0 },
  { id: "gecul", name: "Gecul", symbol: "GECUL", tier: 0 },
];

export const recorded: Backend = {
  source:
    "This copy has no contracts on a public network yet, so the sheet replays a run recorded on a local fork of BSC testnet. No wallet is needed and nothing is sent.",

  shelf: async () => ({
    wallets: [
      { value: "fresh", label: `New wallet ${short(run.creator)}` },
      { value: "old", label: "Old wallet, 4 launches on it" },
    ],
    records: [
      { value: "0", label: "Tier 1, one curve sold out" },
      { value: "none", label: "None, start a new record" },
      { value: "1", label: "Tier 2, needs 3 records, has 1", disabled: true },
    ],
    launches: LAUNCHES,
    keys: [],
  }),

  read: async (id) => ({
    unused: id === "arjuna" ? run.unusedTier1.after : 0,
    graduated: true,
    settled: true,
    expired: false,
    lock: "3 days from creation",
  }),

  async launch(order, report) {
    const details = [
      sent("createToken"),
      order.record === "none"
        ? "Stays in this browser. Keep a copy"
        : `${number(run.proof.bytes)} bytes, made in ${run.proof.seconds} s on the test machine`,
      order.record === "none" ? "Buys open after this call" : sent("attachProven"),
    ];
    for (const [i, detail] of details.entries()) {
      report(i as 0 | 1 | 2, "now", "Working");
      await new Promise((resolve) => setTimeout(resolve, calm ? 0 : 750));
      report(i as 0 | 1 | 2, "done", detail);
    }
    return { id: "arjuna", closing: `${order.name} would now be open for buyers. This was the recorded run, nothing was sent.` };
  },
};
