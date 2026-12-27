/** Tokens anyone can check, and what a connected wallet can do with them. */
import caret from "@phosphor-icons/core/bold/caret-down-bold.svg?raw";
import type { Backend, LaunchCard, Reading, Reason } from "./backend.ts";
import bone from "./img/bone.webp";
import red from "./img/red.webp";
import { once } from "./once.ts";
import { $, arrive, copies, escape, say } from "./ui.ts";

type Tell = (text: string) => void;
type Fact = "creator" | "curve" | "lock";

const curveState = ({ graduated, settled, expired }: Reading) =>
  graduated ? (settled ? "Sold out" : "Sold out, not settled") : expired ? "Did not sell out in 7 days" : "Open";

/** What can be done with a launch right now. */
function actionsFor(backend: Backend, card: LaunchCard, facts: Reading, wallet: string) {
  const { buy, buyLabel, settle } = backend;
  if (facts.settled) return [];
  if (facts.graduated) return [{ name: "Settle this launch", run: (tell: Tell) => settle(card.id, wallet, tell), hint: "Sold out. Settling adds the creator's new record. Any wallet can do it, for a small fee", done: "Settled. Its creator has a new record" }];
  return [
    ...(facts.expired ? [] : [{ name: buyLabel, run: (tell: Tell) => buy(card.id, wallet, tell), hint: `This takes everything that is left on the curve. Your wallet asks up to three times, and the network fees are up to ${facts.buyFee} tBNB of test money. A purchase cannot be undone`, done: "Sold out. Settle it to turn it into a record" }]),
    ...(facts.expired
      ? [{ name: "Give up on it", run: (tell: Tell) => settle(card.id, wallet, tell), hint: "This curve did not sell out in 7 days. Giving up costs the creator's record one tier and cannot be undone", done: "Closed. Its creator's record came back one tier lower" }]
      : []),
  ];
}

/** What a buyer can and cannot take from a token's record. */
const meaning = (tier: number): [string, string][] =>
  tier
    ? [
        ["What this proves", `The creator sold out ${tier} earlier ${tier === 1 ? "launch" : "launches"} made with Topeng. The contract checked that before anyone could buy`],
        ["What it does not prove", "Who the creator is, or which launches those were. Creators can buy their own curves, so it does not prove real demand, and it says nothing about price"],
      ]
    : [["What this means", "This is a first launch, or the creator chose not to show a record. The page cannot tell which"]];

export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** The address of this page with that token open. */
export function copyLink(token: string, label = "Copy link to this answer") {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: label });
  copies(button, () => `${location.origin}/app?token=${token}#check`, "Link copied");
  return button;
}

function drawRow(card: LaunchCard, id: string) {
  const proven = card.tier > 0;
  const mask = proven ? red : bone;
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML =
    `<button type="button" class="tr" aria-expanded="false" aria-controls="${id}"><span><img src="${mask}" alt="" width="34" height="46"><span class="nm">${escape(card.name)}</span> <i>${escape(card.symbol)}</i>${card.yours ? "<em>Yours</em>" : ""}</span>` +
    `<span>${proven ? `<span class="proof">Tier ${card.tier}, proven</span>` : "None shown"}</span><span data-fact="curve">Reading</span><span data-fact="lock">Reading</span>${caret}</button>` +
    `<div class="more" id="${id}"><div><div class="more-in"><div class="pic"><img src="${mask}" alt="" width="400" height="547" loading="lazy"></div><div class="txt">` +
    `<h3>${proven ? `${card.tier} sold-out ${card.tier === 1 ? "launch" : "launches"} behind this creator` : "No record shown"}</h3>` +
    `<dl class="means">${meaning(card.tier).map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join("")}</dl>` +
    `<dl><div><dt>Creator's wallet</dt><dd data-fact="creator">Reading</dd></div><div><dt>Curve, the first sale</dt><dd data-fact="curve">Reading</dd></div><div><dt>Creator's tokens</dt><dd data-fact="lock">Reading</dd></div>` +
    (card.url ? `<div><dt>Token</dt><dd><a href="${escape(card.url)}" target="_blank" rel="noopener">${short(card.id)} on BscScan</a></dd></div>` : "") +
    `</dl><div class="acts"></div><p class="note" role="status"></p></div></div></div></div>`;
  const put = (facts: Partial<Record<Fact, string>>) => {
    for (const cell of row.querySelectorAll<HTMLElement>("[data-fact]")) cell.textContent = facts[cell.dataset.fact as Fact] ?? "Not read";
  };
  const open = (on: boolean) => {
    $("button", row).setAttribute("aria-expanded", String(on));
    $(".more", row).classList.toggle("open", on);
  };
  return { row, put, open };
}

interface Hooks {
  reason: Reason;
  /** Reloads the page's data after a transaction, with that token still open. */
  changed: (token: string) => Promise<void>;
}

export function startTable(backend: Backend, { reason, changed }: Hooks) {
  const table = $("#table");
  const heading = $(".th", table);
  let opened = "";
  /** Counts redraws, so a slow answer never lands in a newer table. */
  let round = 0;
  /** Reads every row again, in place. */
  let look = async () => {};

  const offer = (row: HTMLElement, card: LaunchCard, facts: Reading, wallet: string) => {
    const note = $(".note", row);
    const actions = wallet ? actionsFor(backend, card, facts, wallet) : [];
    if (!wallet && !facts.settled) note.innerHTML = '<a href="#launch">Connect a wallet</a> to buy or settle this launch';
    const buttons = actions.map(({ name, run, done, hint }) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: name });
      button.addEventListener("click", () => {
        note.textContent = "Checking the curve";
        void once(
          button,
          async () => {
            await run((text) => (note.textContent = text));
            await changed(card.id);
            say($(".row [aria-expanded=true] ~ .more .note", table), escape(done));
          },
          (error) => (note.textContent = `${reason(error)}. The button above tries again`),
        );
      });
      note.textContent = hint;
      return button;
    });
    $(".acts", row).replaceChildren(...buttons, copyLink(card.id));
  };

  return {
    look: () => look(),
    /** An address that led nowhere must not leave another token's answer open under it. */
    fold() {
      opened = "";
      table.querySelectorAll("[aria-expanded]").forEach((button) => button.setAttribute("aria-expanded", "false"));
      table.querySelectorAll(".more").forEach((more) => more.classList.remove("open"));
    },
    clear() {
      round++;
      table.replaceChildren(heading);
      look = async () => {};
    },
    draw(launches: LaunchCard[], wallet: string, open = opened) {
      const mine = ++round;
      const first = !table.querySelector(".row");
      opened = launches.some((l) => l.id === open) ? open : "";
      const rows = launches.map((card, i) => ({ card, ...drawRow(card, `token-${i}`) }));
      table.replaceChildren(heading, ...rows.map(({ row }) => row));
      if (!rows.length) table.insertAdjacentHTML("beforeend", '<p class="offline">No launches yet. <a href="#launch">Make the first one</a></p>');
      const seen = new Map<string, string>();
      look = async () => {
        const answers = await Promise.allSettled(
          rows.map(async ({ card, row, put }) => {
            try {
              const facts = await backend.read(card.id);
              if (mine !== round) return;
              put({ curve: curveState(facts), lock: facts.lock, creator: short(facts.creator) });
              // Buttons stay as they are until something about the launch changes.
              const state = curveState(facts);
              if (seen.get(card.id) !== state) offer(row, card, facts, wallet);
              seen.set(card.id, state);
            } catch (error) {
              if (mine === round && !seen.has(card.id)) {
                put({});
                $(".note", row).textContent = `The chain could not be read: ${reason(error)}`;
              }
              throw error;
            }
          }),
        );
        if (answers.some(({ status }) => status === "rejected")) throw new Error("some launches could not be read");
      };
      for (const { card, row, open: unfold } of rows) {
        unfold(card.id === opened);
        $("button", row).addEventListener("click", () => {
          opened = opened === card.id ? "" : card.id;
          rows.forEach((other) => other.open(other.card.id === opened));
        });
      }
      if (first) arrive(table.querySelectorAll(".row"), { y: 24 });
    },
  };
}
