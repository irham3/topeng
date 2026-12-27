/** The launch form. One face for the visitor's own wallet and for the replay of our run. */
import { animate } from "motion";
import gsap from "gsap";
import type { Backend, Choice, Gate, Reason, Shelf } from "./backend.ts";
import { calm } from "./env.ts";
import { once } from "./once.ts";
import { $, choose, escape, say, tick } from "./ui.ts";
import { drawGate } from "./wallet-view.ts";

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

interface Desk {
  shelf: Shelf;
  gate?: Gate;
}

interface Hooks {
  reason: Reason;
  /** Reloads the page's data. After a launch it gets the new token. */
  reload: (token?: string) => Promise<void>;
  /** A launch ended, well or not. */
  finished: () => void;
}

/** With two ways to launch the visitor can switch between them. The first one opens. */
export function startOrder(ways: Backend[], { reason, reload, finished }: Hooks) {
  const desks = new Map<Backend, Desk>();
  let way = ways[0]!;
  const form = $<HTMLFormElement>("#order");
  const fields = $("#fields");
  const wallets = $("#wallets");
  const records = $("#records");
  const name = $<HTMLInputElement>("#name");
  const symbol = $<HTMLInputElement>("#symbol");
  const advice = $("#advice");
  const go = $<HTMLButtonElement>("#go");
  const calls = $("#calls");

  /** More than the choice to show none. */
  const offersRecords = (backend: Backend) => (desks.get(backend)?.shelf.records.length ?? 0) > 1;
  const busy = () => go.ariaDisabled === "true";
  const advise = (text: string, warn = false) => {
    say(advice, escape(text));
    advice.dataset.warn = String(warn);
  };
  const proven = () => picked(records) !== "none";
  const tier = () => desks.get(way)?.shelf.records.find((r) => r.value === picked(records))?.label ?? "";

  /** The buyer's side of the token in the form. */
  const preview = (done: boolean) => {
    $("#out-name").innerHTML = `${escape(name.value.trim() || "No name yet")} <i>${escape(symbol.value.trim())}</i>`;
    say($("#out-rec"), !done ? "Record not attached yet" : proven() ? `<span class="proof">${escape(tier())}, proven</span>` : "No record shown");
    say($("#out-buy"), done ? "Buying is open" : "Buying is closed");
    gsap.to("#out .coat", { clipPath: `inset(0 0 ${done && proven() ? 0 : 100}% 0)`, duration: calm ? 0 : 0.9, ease: "power2.inOut" });
  };
  const refresh = () => {
    const { chain } = way;
    const gate = desks.get(way)?.gate;
    const before = chain?.launchedBefore(picked(wallets));
    if (picked(wallets) === "old") advise("This wallet already shows its launches. A proof on top of it hides nothing, so use a new one", true);
    else if (gate) advise("");
    else if (proven() && before) advise("This wallet already launched a token here, so buyers can link the two. Switch to a new account in your wallet", true);
    else if (proven() && chain && before === undefined) advise("We could not check whether this wallet launched before. If it did, buyers can link the two", true);
    else if (proven()) advise(`Buyers will see ${tier().toLowerCase()}. They will not see which launches earned it`);
    else advise("Buyers will see a creator with no record. Sell out the curve to earn tier 1");
    go.textContent = `${chain ? "Launch" : "Replay the launch of"} ${name.value.trim() || "the token"}`;
    go.disabled = !name.value.trim() || !symbol.value.trim() || !picked(wallets) || Boolean(gate);
    const steps = proven()
      ? ["Create the token", "Prove the record", "Attach the proof"]
      : ["Create the token", "Make a new key", "Start a first record"];
    calls.innerHTML = steps.map((title) => `<li><i>${tick}</i><span>${title}</span><span></span></li>`).join("");
    preview(false);
  };

  const draw = (hadRecords: boolean) => {
    const desk = desks.get(way);
    const ready = Boolean(desk?.shelf.wallets.length);
    $("#mode").textContent = way.mode;
    // Nothing to fill in before there is a wallet to launch from.
    fields.hidden = $("#out").hidden = !ready;
    form.dataset.step = ready ? "launch" : "wallet";
    drawGate($("#gate"), desk ? desk.gate : undefined, () => reload(), reason);
    if (!desk) return;
    fill(wallets, desk.shelf.wallets);
    // A first record is what the visitor was working towards, so it is picked for them.
    fill(records, desk.shelf.records, hadRecords || desk.shelf.records.length < 2);
    // A running launch keeps its steps and its preview.
    if (!busy()) refresh();
  };

  const switcher = $("#ways");
  switcher.hidden = ways.length < 2;
  switcher.replaceChildren(
    ...ways.map((choice) => {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: choice.name });
      button.setAttribute("aria-pressed", String(choice === way));
      button.addEventListener("click", () => {
        if (choice === way || busy()) return;
        const hadRecords = offersRecords(way);
        way = choice;
        choose(switcher.children, button);
        draw(hadRecords);
      });
      return button;
    }),
  );
  for (const group of [wallets, records]) group.addEventListener("change", refresh);
  for (const field of [name, symbol]) field.addEventListener("input", refresh);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (go.disabled || busy()) return;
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
    const inputs = form.querySelectorAll<HTMLInputElement>("input:not(:disabled)");
    inputs.forEach((field) => (field.disabled = true));
    void once(
      go,
      async () => {
        const { id, closing } = await way.launch(order, report);
        preview(true);
        advise(closing);
        if (way.chain) await reload(id);
      },
      (error) => {
        report(reached, "failed", "Stopped here");
        advise(`${reason(error)}${reached > 0 ? " Press the button again to go on from here" : ""}`, true);
      },
    ).finally(() => {
      inputs.forEach((field) => (field.disabled = false));
      finished();
    });
  });

  return {
    busy,
    /** New data for one way to launch. Without a desk its old data leaves the screen. */
    update(changed: Backend, desk?: Desk) {
      const hadRecords = offersRecords(changed);
      if (desk) desks.set(changed, desk);
      else desks.delete(changed);
      if (changed === way) draw(hadRecords);
    },
  };
}
