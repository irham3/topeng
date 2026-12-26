/** The order sheet, the launch check and the key drawer. One face for the live chain and the replay. */
import { animate, stagger } from "motion";
import type { SlInput, SlSelect } from "@shoelace-style/shoelace";
import "@shoelace-style/shoelace/dist/components/select/select.js";
import "@shoelace-style/shoelace/dist/components/option/option.js";
import "@shoelace-style/shoelace/dist/components/input/input.js";
import check from "@phosphor-icons/core/bold/check-bold.svg?raw";
import type { Backend, Choice, LaunchCard, Shelf } from "./backend.ts";
import { calm } from "./env.ts";
import bustOne from "./img/bust-one.webp";
import bustRaw from "./img/bust-raw.webp";
import maskOne from "./img/mask-one.webp";
import maskRaw from "./img/mask-raw.webp";
import { $, escape, press, say } from "./ui.ts";

const fill = (select: SlSelect, choices: Choice[], fallback?: string) => {
  const kept = String(select.value);
  select.replaceChildren(
    ...choices.map(({ value, label, disabled }) => {
      const option = document.createElement("sl-option");
      Object.assign(option, { value, textContent: label, disabled: !!disabled });
      return option;
    }),
  );
  select.value = choices.some((c) => c.value === kept) ? kept : (fallback ?? choices[0]?.value ?? "");
};

/** Run one action at a time per button. It stays focusable while it runs. */
async function run(button: HTMLElement, action: () => Promise<void>, failed: (error: unknown) => void) {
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

export async function startApp(backend: Backend, reason: (error: unknown) => string) {
  const { chain } = backend;
  const wallet = $<SlSelect>("#wallet");
  const record = $<SlSelect>("#record");
  const name = $<SlInput>("#name");
  const symbol = $<SlInput>("#symbol");
  const advice = $("#advice");
  const button = $<HTMLButtonElement>("#launch");
  const connect = $<HTMLButtonElement>("#connect");
  const stamps = $("#stamps");
  const sitter = $<HTMLImageElement>("#sitter");
  const plaque = $("#plaque");
  const reading = $("#reading");
  const hung = $("#hung");
  let shelf: Shelf = { wallets: [], records: [], launches: [], keys: [] };
  let chosen = "";

  const advise = (text: string, tone: "plain" | "warn" = "plain") => {
    if (advice.textContent !== text) say(advice, escape(text));
    advice.dataset.warn = String(tone === "warn");
  };
  const proven = () => record.value !== "none";

  const refresh = () => {
    const src = proven() ? bustOne : bustRaw;
    if (sitter.getAttribute("src") !== src) {
      sitter.src = src;
      if (!calm) void animate(sitter, { rotate: [proven() ? -5 : 5, 0], y: [-16, 0] }, { type: "spring", stiffness: 260, damping: 13 });
    }
    const tier = shelf.records.find((r) => r.value === record.value)?.label.match(/^Tier \d+/)?.[0].toLowerCase();
    sitter.alt = proven() ? "The creator behind a painted mask, record proven" : "The creator behind an unpainted mask, no record";
    $("b", plaque).textContent = name.value || "No name yet";
    $("span", plaque).textContent = `${symbol.value || "?"}, ${tier ?? "no record yet"}`;
    if (wallet.value === "old") advise("This wallet already shows 4 launches. A mask on top of it hides nothing, so use a new one.", "warn");
    else if (!wallet.value) advise("Connect a wallet that has never launched. Fund it from somewhere that does not point back to you.");
    else if (proven()) advise(`Buyers will see ${tier}. They will not see which launches earned it.`);
    else advise("Buyers will see a creator with no record. Sell out the curve to earn tier 1.");
    button.textContent = `${chain ? "Launch" : "Replay the launch of"} ${name.value || "the token"}`;
    button.disabled = !name.value.trim() || !symbol.value.trim() || !wallet.value;
    const titles = ["Create the token", proven() ? "Prove the record" : "Cut a new key", proven() ? "Attach the proof" : "Attach its hash"];
    stamps.innerHTML = titles.map((title) => `<li><i>${check}</i><div><b>${title}</b><span>Not started</span></div></li>`).join("");
  };

  // Check a launch: masks on the wall, one tag to read.
  const read = async (card: LaunchCard) => {
    chosen = card.id;
    [...hung.children].forEach((b) => b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.id === card.id)));
    const facts = await backend.read(card.id);
    if (chosen !== card.id) return;
    const curve = facts.graduated ? (facts.settled ? "Sold out, record added" : "Sold out, not settled") : facts.expired ? "Did not sell out in 7 days" : "Open";
    const rows = [
      ["Track record", card.tier ? `Tier ${card.tier}, proven` : "None shown"],
      ["Which earlier launches", card.tier ? "Hidden" : "None claimed"],
      ...(card.tier ? [["Unused records it could be", String(facts.unused)]] : []),
      ["Creator's tokens locked", facts.lock],
      ["Curve", curve],
    ];
    reading.innerHTML =
      `<h3>${escape(card.name)} <small>${escape(card.symbol)}</small></h3>` +
      `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` +
      (card.tier ? "" : `<p class="aside">No record can mean a first launch, or a creator who chose not to show one.</p>`) +
      (card.url ? `<p class="aside"><a href="${escape(card.url)}" target="_blank" rel="noopener">See the token on BscScan</a></p>` : "") +
      `<div class="acts"></div><p class="aside" id="act-note" role="status"></p>`;
    if (chain) offer(card, facts.graduated, facts.settled, facts.expired);
    if (calm) return;
    void animate(reading, { rotate: [-4, 0], y: [-18, 0] }, { type: "spring", stiffness: 240, damping: 12 });
    void animate(reading.querySelectorAll("dl div"), { x: [18, 0] }, { delay: stagger(0.05), type: "spring", stiffness: 300, damping: 24 });
  };
  const offer = (card: LaunchCard, graduated: boolean, settled: boolean, expired: boolean) => {
    if (!chain || settled) return;
    const act = (text: string, action: () => Promise<void>, done: string) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "paddle", textContent: text });
      press(b);
      b.addEventListener("click", () => {
        const note = $("#act-note");
        note.textContent = "Waiting for the network";
        void run(
          b,
          async () => {
            await action();
            await load();
            $("#act-note").textContent = done;
          },
          (error) => (note.textContent = reason(error)),
        );
      });
      $(".acts", reading).append(b);
    };
    const { buy, settle } = chain;
    if (graduated) act("Settle this launch", () => settle(card.id, String(wallet.value)), "Settled. The next record is in the tree.");
    else {
      if (buy) act("Buy the whole curve", () => buy(card.id, String(wallet.value)), "Sold out. It can be settled now.");
      if (expired) act("Give up on it", () => settle(card.id, String(wallet.value)), "Closed. Its creator's record came back one tier lower.");
    }
  };

  const drawKeys = () => {
    $("#keys").replaceChildren(
      ...shelf.keys.map(({ secret, tier }) => {
        const item = document.createElement("li");
        const label = Object.assign(document.createElement("span"), { textContent: tier ? `Tier ${tier}, ready` : "Waiting to settle, or used" });
        const copy = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy key" });
        copy.setAttribute("aria-label", tier ? `Copy the tier ${tier} key` : "Copy the waiting or used key");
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
    if (!shelf.keys.length) $("#keys").innerHTML = "<li>None yet. Your first launch cuts one.</li>";
  };

  async function load(select?: string) {
    shelf = await backend.shelf();
    fill(wallet, shelf.wallets);
    fill(record, shelf.records);
    connect.hidden = !chain?.connect || shelf.wallets.length > 0;
    hung.innerHTML = shelf.launches
      .map((l) => `<button type="button" data-id="${escape(l.id)}"><img src="${l.tier ? maskOne : maskRaw}" alt="" width="520" height="680" loading="lazy"><span>${escape(l.name)}</span></button>`)
      .join("");
    [...hung.children].forEach((b, i) => b.addEventListener("click", () => void read(shelf.launches[i]!).catch(unreadable)));
    drawKeys();
    const card = shelf.launches.find((l) => l.id === (select ?? chosen)) ?? shelf.launches[0];
    if (card) await read(card).catch(unreadable);
    else reading.innerHTML = "<h3>No launches yet</h3><p>Make the first one on the sheet above.</p>";
  }
  const unreadable = (error: unknown) => (reading.textContent = `This launch could not be read: ${reason(error)}`);

  $("#source").textContent = backend.source;
  $("#keybox").hidden = !chain;
  await Promise.all(["sl-select", "sl-option", "sl-input"].map((tag) => customElements.whenDefined(tag)));
  for (const field of [wallet, record]) field.addEventListener("sl-change", refresh);
  for (const field of [name, symbol]) field.addEventListener("sl-input", refresh);
  await load();
  refresh();

  $<HTMLFormElement>("#order").addEventListener("submit", (event) => {
    event.preventDefault();
    if (button.disabled || button.ariaDisabled === "true") return;
    refresh();
    const list = [...stamps.children] as HTMLElement[];
    let reached = 0;
    const report = (i: number, state: string, detail: string) => {
      reached = i;
      const item = list[i]!;
      item.dataset.state = state;
      $("span", item).textContent = detail;
      if (state === "done" && !calm) void animate($("i", item), { scale: [2.1, 1], rotate: [-22, -8] }, { type: "spring", stiffness: 420, damping: 17 });
    };
    const fields = [wallet, record, name, symbol];
    fields.forEach((f) => (f.disabled = true));
    void run(
      button,
      async () => {
        const order = { wallet: String(wallet.value), record: String(record.value), name: name.value.trim(), symbol: symbol.value.trim() };
        const { id, closing } = await backend.launch(order, report);
        if (chain) await load(id);
        advise(closing);
      },
      (error) => {
        report(reached, "failed", "Stopped here");
        advise(`${reason(error)}${reached > 0 ? " Press the button again to go on from here." : ""}`, "warn");
      },
    ).finally(() => fields.forEach((f) => (f.disabled = false)));
  });
  connect.addEventListener("click", () => {
    void run(
      connect,
      async () => {
        await chain?.connect?.();
        await load();
        refresh();
      },
      (error) => advise(reason(error), "warn"),
    );
  });
  const input = $<HTMLInputElement>("#import-key");
  $<HTMLFormElement>("#import-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const note = $("#import-note");
    void run(
      $("#import"),
      async () => {
        chain?.importKey(input.value.trim());
        input.value = "";
        input.ariaInvalid = "false";
        note.textContent = "Added.";
        await load();
        refresh();
      },
      (error) => {
        note.textContent = reason(error);
        input.ariaInvalid = "true";
      },
    );
  });
  press(button);
  press(connect);
}
