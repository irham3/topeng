/** The token table, the launch form and the key drawer. One face for the live chain and the replay. */
import { animate } from "motion";
import gsap from "gsap";
import caret from "@phosphor-icons/core/bold/caret-down-bold.svg?raw";
import type { Backend, ChainActions, Choice, Gate, LaunchCard, Reading, Shelf } from "./backend.ts";
import { calm } from "./env.ts";
import bone from "./img/bone.webp";
import red from "./img/red.webp";
import { $, arrive, choose, escape, say, tick } from "./ui.ts";

type Reason = (error: unknown) => string;

/** Run one action at a time per button. It stays focusable while it runs. */
async function once(button: HTMLElement, action: () => Promise<void>, failed: (error: unknown) => void) {
  if (button.ariaDisabled === "true") return;
  button.ariaDisabled = "true";
  try {
    await action();
  } catch (error) {
    failed(error);
  } finally {
    button.ariaDisabled = "false";
  }
}

const picked = (group: HTMLElement) => group.querySelector<HTMLInputElement>("input:checked")?.value ?? "";

function fill(group: HTMLElement, choices: Choice[], keep = true) {
  const kept = keep ? picked(group) : "";
  const chosen = choices.some((c) => c.value === kept) ? kept : choices[0]?.value;
  group.innerHTML = choices
    .map(({ value, label, note, disabled }) => {
      const state = `${value === chosen ? " checked" : ""}${disabled ? " disabled" : ""}`;
      return `<label><input type="radio" name="${group.id}" value="${escape(value)}"${state}><span>${escape(label)}${note ? `<small>${escape(note)}</small>` : ""}</span></label>`;
    })
    .join("");
}

const curveState = ({ graduated, settled, expired }: Reading) =>
  graduated ? (settled ? "Sold out" : "Sold out, not settled") : expired ? "Did not sell out in 7 days" : "Open";

/** What can be done with a launch right now, on a chain this page can write to. */
function actionsFor(chain: ChainActions, card: LaunchCard, facts: Reading, wallet: () => string) {
  const { buy, buyLabel, settle } = chain;
  if (facts.settled) return [];
  if (facts.graduated) return [{ name: "Settle this launch", run: () => settle(card.id, wallet()), done: "Settled. Its creator has a new record" }];
  return [
    ...(facts.expired ? [] : [{ name: buyLabel, run: () => buy(card.id, wallet()), done: "Sold out. Settle it to turn it into a record" }]),
    ...(facts.expired
      ? [{ name: "Give up on it", run: () => settle(card.id, wallet()), done: "Closed. Its creator's record came back one tier lower" }]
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

/** How often to look again while the wallet waits for test BNB. */
const LOOK_AGAIN = 8_000;

/** With two backends the visitor can switch between them. The first one opens. */
export async function startApp(backends: Backend[], reason: Reason) {
  let backend = backends[0]!;
  let gate: Gate | undefined;
  let timer = 0;
  const table = $("#table");
  const heading = $(".th", table);
  const wallets = $("#wallets");
  const records = $("#records");
  const name = $<HTMLInputElement>("#name");
  const symbol = $<HTMLInputElement>("#symbol");
  const advice = $("#advice");
  const go = $<HTMLButtonElement>("#go");
  const gateBox = $("#gate");
  const ways = $("#ways");
  const calls = $("#calls");
  let shelf: Shelf = { wallets: [], records: [], launches: [], keys: [] };
  let opened = "";
  /** Counts reloads, so a slow answer never lands in a newer table. */
  let round = 0;

  const advise = (text: string, warn = false) => {
    say(advice, escape(text));
    advice.dataset.warn = String(warn);
  };
  const proven = () => picked(records) !== "none";
  const tier = () => shelf.records.find((r) => r.value === picked(records))?.label ?? "";

  /** The buyer's side of the token in the form. */
  const preview = (done: boolean) => {
    $("#out-name").innerHTML = `${escape(name.value.trim() || "No name yet")} <i>${escape(symbol.value.trim())}</i>`;
    say($("#out-rec"), !done ? "Record not attached yet" : proven() ? `<span class="proof">${escape(tier())}, proven</span>` : "No record shown");
    say($("#out-buy"), done ? "Buying is open" : "Buying is closed");
    gsap.to("#out .coat", { clipPath: `inset(0 0 ${done && proven() ? 0 : 100}% 0)`, duration: calm ? 0 : 0.9, ease: "power2.inOut" });
  };
  const refresh = () => {
    const { chain } = backend;
    const before = chain?.launchedBefore(picked(wallets));
    if (picked(wallets) === "old") advise("This wallet already shows its launches. A proof on top of it hides nothing, so use a new one", true);
    else if (gate) advise("");
    else if (proven() && before) advise("This wallet already launched a token here, so buyers can link the two. Switch to a new account in your wallet", true);
    else if (proven() && chain && before === undefined) advise("We could not check whether this wallet launched before. If it did, buyers can link the two", true);
    else if (proven()) advise(`Buyers will see ${tier().toLowerCase()}. They will not see which launches earned it`);
    else advise("Buyers will see a creator with no record. Sell out the curve to earn tier 1");
    go.textContent = `${backend.chain ? "Launch" : "Replay the launch of"} ${name.value.trim() || "the token"}`;
    go.disabled = !name.value.trim() || !symbol.value.trim() || !picked(wallets) || Boolean(gate);
    const steps = proven()
      ? ["Create the token", "Prove the record", "Attach the proof"]
      : ["Create the token", "Make a new key", "Start a first record"];
    calls.innerHTML = steps.map((title) => `<li><i>${tick}</i><span>${title}</span><span></span></li>`).join("");
    preview(false);
  };

  const offer = (row: HTMLElement, card: LaunchCard, facts: Reading) => {
    const { chain } = backend;
    if (!chain) return;
    const note = $(".note", row);
    if (!picked(wallets)) {
      if (!facts.settled) note.innerHTML = '<a href="#launch">Connect a wallet</a> to buy or settle this launch';
      return;
    }
    for (const { name: label, run, done } of actionsFor(chain, card, facts, () => picked(wallets))) {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: label });
      button.addEventListener("click", () => {
        note.textContent = "Waiting for the network";
        void once(
          button,
          async () => {
            await run();
            await load(card.id);
            refresh();
            say($(".row [aria-expanded=true] ~ .more .note", table), escape(done));
          },
          (error) => (note.textContent = reason(error)),
        );
      });
      $(".acts", row).append(button);
    }
  };

  const drawTable = () => {
    const mine = ++round;
    if (!shelf.launches.some((l) => l.id === opened)) opened = shelf.launches[0]?.id ?? "";
    const rows = shelf.launches.map((card, i) => ({ card, ...drawRow(card, `token-${i}`) }));
    table.replaceChildren(heading, ...rows.map(({ row }) => row));
    if (!rows.length) table.insertAdjacentHTML("beforeend", '<p class="offline">No launches yet. Make the first one in the form below</p>');
    for (const { card, row, put, open } of rows) {
      open(card.id === opened);
      $("button", row).addEventListener("click", () => {
        opened = opened === card.id ? "" : card.id;
        rows.forEach((other) => other.open(other.card.id === opened));
      });
      backend.read(card.id).then(
        (facts) => {
          if (mine !== round) return;
          put({ curve: curveState(facts), lock: facts.lock, unused: String(facts.unused) });
          offer(row, card, facts);
        },
        (error: unknown) => {
          if (mine !== round) return;
          put({});
          $(".note", row).textContent = `The chain could not be read: ${reason(error)}`;
        },
      );
    }
  };

  const drawKeys = () => {
    const list = $("#keys");
    list.replaceChildren(
      ...shelf.keys.map(({ secret, tier: level }) => {
        const item = document.createElement("li");
        const label = Object.assign(document.createElement("span"), { textContent: level ? `Tier ${level}, ready` : "Waiting to settle, or used" });
        const copy = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy key" });
        copy.setAttribute("aria-label", level ? `Copy the tier ${level} key` : "Copy the waiting or used key");
        copy.addEventListener("click", () => {
          navigator.clipboard.writeText(String(secret)).then(
            () => (copy.textContent = "Copied"),
            () => (copy.textContent = "Copy failed"),
          );
        });
        item.append(label, copy);
        return item;
      }),
    );
    if (!shelf.keys.length) list.innerHTML = "<li>None yet. Your first launch makes one</li>";
  };

  /** One missing thing at a time, with the button that fixes it. */
  const drawGate = () => {
    clearTimeout(timer);
    gateBox.hidden = !gate;
    if (!gate) return gateBox.replaceChildren();
    const { text, label, act, also, waiting } = gate;
    const button = document.createElement(typeof act === "string" ? "a" : "button");
    button.className = "btn";
    button.textContent = label;
    if (button instanceof HTMLAnchorElement) Object.assign(button, { href: act, target: "_blank", rel: "noopener" });
    else {
      button.type = "button";
      button.addEventListener("click", () => {
        void once(button, async () => { await (act as () => Promise<void>)(); await reload(); }, (error) => ($("p", gateBox).textContent = reason(error)));
      });
    }
    const more = also && Object.assign(document.createElement("a"), { href: also.url, target: "_blank", rel: "noopener", textContent: also.label });
    gateBox.replaceChildren(Object.assign(document.createElement("p"), { textContent: text }), button, ...(more ? [more] : []));
    if (waiting) timer = window.setTimeout(() => void lookAgain(), LOOK_AGAIN);
  };
  const lookAgain = async () => {
    gate = await backend.chain?.gate?.().catch(() => gate);
    drawGate();
    refresh();
  };
  const reload = async () => {
    await load();
    refresh();
  };

  async function load(open = opened) {
    const from = backend;
    gate = await from.chain?.gate?.();
    const next = await from.shelf();
    // The visitor switched while this was loading.
    if (from !== backend) return;
    const hadRecords = shelf.records.length > 1;
    shelf = next;
    opened = open;
    fill(wallets, shelf.wallets);
    // A first record is what the visitor was working towards, so it is picked for them.
    fill(records, shelf.records, hadRecords || shelf.records.length < 2);
    $("#from-field").hidden = !shelf.wallets.length;
    drawGate();
    drawTable();
    drawKeys();
  }

  const show = async () => {
    $("#mode").textContent = backend.mode;
    $("#keybox").hidden = !backend.chain;
    await load();
    $("#source").textContent = backend.source;
  };
  if (backends.length > 1) {
    ways.hidden = false;
    ways.replaceChildren(
      ...backends.map((choice) => {
        const button = Object.assign(document.createElement("button"), { type: "button", textContent: choice.name });
        button.setAttribute("aria-pressed", String(choice === backend));
        button.addEventListener("click", () => {
          if (choice === backend || go.ariaDisabled === "true") return;
          backend = choice;
          choose(ways.children, button);
          gate = undefined;
          drawGate();
          show().then(refresh, (error: unknown) => advise(`The chain could not be read: ${reason(error)}`, true));
        });
        return button;
      }),
    );
  }
  for (const { chain } of backends) {
    chain?.watch?.(() => {
      // A launch that is running keeps the account it started with.
      if (backend.chain === chain && go.ariaDisabled !== "true") void reload();
    });
  }
  await show();
  arrive(table.querySelectorAll(".row"), { y: 24 });
  refresh();
  for (const group of [wallets, records]) group.addEventListener("change", refresh);
  for (const field of [name, symbol]) field.addEventListener("input", refresh);

  $<HTMLFormElement>("#order").addEventListener("submit", (event) => {
    event.preventDefault();
    if (go.disabled || go.ariaDisabled === "true") return;
    refresh();
    const items = [...calls.children] as HTMLElement[];
    let reached = 0;
    const report = (step: number, state: string, detail: string) => {
      reached = step;
      const item = items[step]!;
      item.className = state;
      item.dataset.state = state;
      item.lastElementChild!.innerHTML = detail;
      if (state === "done" && !calm) void animate($("i", item), { scale: [0.5, 1] }, { type: "spring", stiffness: 500, damping: 18 });
    };
    const order = { wallet: picked(wallets), record: picked(records), name: name.value.trim(), symbol: symbol.value.trim() };
    const fields = $<HTMLFormElement>("#order").querySelectorAll<HTMLInputElement>("input:not(:disabled)");
    fields.forEach((field) => (field.disabled = true));
    void once(
      go,
      async () => {
        const { id, closing } = await backend.launch(order, report);
        preview(true);
        advise(closing);
        if (backend.chain) await load(id);
      },
      (error) => {
        report(reached, "failed", "Stopped here");
        advise(`${reason(error)}${reached > 0 ? " Press the button again to go on from here" : ""}`, true);
      },
    ).finally(() => fields.forEach((field) => (field.disabled = false)));
  });
  const saved = $<HTMLInputElement>("#import-key");
  $<HTMLFormElement>("#import-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const note = $("#import-note");
    void once(
      $("#import"),
      async () => {
        backend.chain?.importKey(saved.value.trim());
        saved.value = "";
        saved.ariaInvalid = "false";
        note.textContent = "Added";
        await load();
        refresh();
      },
      (error) => {
        note.textContent = reason(error);
        saved.ariaInvalid = "true";
      },
    );
  });
}
