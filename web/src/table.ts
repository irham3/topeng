/** Tokens anyone can check, and what a connected wallet can do with them. */
import caret from "@phosphor-icons/core/bold/caret-down-bold.svg?raw";
import type { Backend, ChainActions, LaunchCard, Reading, Reason } from "./backend.ts";
import bone from "./img/bone.webp";
import red from "./img/red.webp";
import { once } from "./once.ts";
import { $, arrive, escape, say } from "./ui.ts";

const curveState = ({ graduated, settled, expired }: Reading) =>
  graduated ? (settled ? "Sold out" : "Sold out, not settled") : expired ? "Did not sell out in 7 days" : "Open";

/** What can be done with a launch right now, on a chain this page can write to. */
function actionsFor(chain: ChainActions, card: LaunchCard, facts: Reading, wallet: string) {
  const { buy, buyLabel, settle } = chain;
  if (facts.settled) return [];
  if (facts.graduated) return [{ name: "Settle this launch", run: () => settle(card.id, wallet), done: "Settled. Its creator has a new record" }];
  return [
    ...(facts.expired ? [] : [{ name: buyLabel, run: () => buy(card.id, wallet), done: "Sold out. Settle it to turn it into a record" }]),
    ...(facts.expired
      ? [{ name: "Give up on it", run: () => settle(card.id, wallet), done: "Closed. Its creator's record came back one tier lower" }]
      : []),
  ];
}

function drawRow(card: LaunchCard, id: string) {
  const proven = card.tier > 0;
  const mask = proven ? red : bone;
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML =
    `<button type="button" class="tr" aria-expanded="false" aria-controls="${id}"><span><img src="${mask}" alt="" width="34" height="46">${escape(card.name)} <i>${escape(card.symbol)}</i></span>` +
    `<span>${proven ? `<span class="proof">Tier ${card.tier}, proven</span>` : "None shown"}</span><span data-fact="curve">Reading</span><span data-fact="lock">Reading</span>${caret}</button>` +
    `<div class="more" id="${id}"><div><div class="more-in"><div class="pic"><img src="${mask}" alt="" width="400" height="547" loading="lazy"></div><div class="txt">` +
    `<h3>${proven ? `${card.tier} sold-out ${card.tier === 1 ? "launch" : "launches"} behind this creator` : "No record shown"}</h3>` +
    `<p>${proven ? "The registry checked the proof before anyone could buy. It does not know which launch earned the record" : "This can mean a first launch, or a creator who chose not to show a record. Topeng does not tell you which"}</p>` +
    `<dl><div><dt>Curve</dt><dd data-fact="curve">Reading</dd></div><div><dt>Creator's tokens</dt><dd data-fact="lock">Reading</dd></div>` +
    (proven ? `<div><dt>Unused tier ${card.tier} records left</dt><dd data-fact="unused">Reading</dd></div>` : "") +
    (card.url ? `<div><dt>Token</dt><dd><a href="${escape(card.url)}" target="_blank" rel="noopener">See it on BscScan</a></dd></div>` : "") +
    `</dl><div class="acts"></div><p class="note" role="status"></p></div></div></div></div>`;
  const put = (facts: Partial<Record<"curve" | "lock" | "unused", string>>) => {
    for (const cell of row.querySelectorAll<HTMLElement>("[data-fact]")) cell.textContent = facts[cell.dataset.fact as "curve"] ?? "Not read";
  };
  const open = (on: boolean) => {
    $("button", row).setAttribute("aria-expanded", String(on));
    $(".more", row).classList.toggle("open", on);
  };
  return { row, put, open };
}

/** `changed` reloads the page's data after a transaction, with that token still open. */
export function startTable(backend: Backend, reason: Reason, changed: (token: string) => Promise<void>) {
  const table = $("#table");
  const heading = $(".th", table);
  let opened = "";
  /** Counts redraws, so a slow answer never lands in a newer table. */
  let round = 0;

  const offer = (row: HTMLElement, card: LaunchCard, facts: Reading, wallet: string) => {
    const { chain } = backend;
    if (!chain) return;
    const note = $(".note", row);
    if (!wallet) {
      if (!facts.settled) note.innerHTML = '<a href="#launch">Connect a wallet</a> to buy or settle this launch';
      return;
    }
    for (const { name, run, done } of actionsFor(chain, card, facts, wallet)) {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: name });
      button.addEventListener("click", () => {
        note.textContent = "Waiting for the network";
        void once(
          button,
          async () => {
            await run();
            await changed(card.id);
            say($(".row [aria-expanded=true] ~ .more .note", table), escape(done));
          },
          (error) => (note.textContent = reason(error)),
        );
      });
      $(".acts", row).append(button);
    }
  };

  return {
    draw(launches: LaunchCard[], wallet: string, open = opened) {
      const mine = ++round;
      const first = !table.querySelector(".row");
      opened = launches.some((l) => l.id === open) ? open : (launches[0]?.id ?? "");
      const rows = launches.map((card, i) => ({ card, ...drawRow(card, `token-${i}`) }));
      table.replaceChildren(heading, ...rows.map(({ row }) => row));
      if (!rows.length) table.insertAdjacentHTML("beforeend", '<p class="offline">No launches yet. <a href="#launch">Make the first one</a></p>');
      for (const { card, row, put, open: unfold } of rows) {
        unfold(card.id === opened);
        $("button", row).addEventListener("click", () => {
          opened = opened === card.id ? "" : card.id;
          rows.forEach((other) => other.open(other.card.id === opened));
        });
        backend.read(card.id).then(
          (facts) => {
            if (mine !== round) return;
            put({ curve: curveState(facts), lock: facts.lock, unused: String(facts.unused) });
            offer(row, card, facts, wallet);
          },
          (error: unknown) => {
            if (mine !== round) return;
            put({});
            $(".note", row).textContent = `The chain could not be read: ${reason(error)}`;
          },
        );
      }
      if (first) arrive(table.querySelectorAll(".row"), { y: 24 });
    },
  };
}
