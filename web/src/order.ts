/** The launch form, and what is left of a launch afterwards. */
import { animate } from "motion";
import gsap from "gsap";
import type { Backend, Choice, Gate, LaunchCard, Reason, Shelf } from "./backend.ts";
import { loadDraft, saveDraft } from "./draft.ts";
import { calm } from "./env.ts";
import { once } from "./once.ts";
import { $, escape, say, tick } from "./ui.ts";
import { copyKey } from "./keys-view.ts";
import { copyLink } from "./table.ts";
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

export function startOrder(backend: Backend, { reason, reload, finished }: Hooks) {
  let desk: Desk | undefined;
  /** The record key of a launch that just succeeded. The form stays as it was until the visitor starts another. */
  let opened: bigint | undefined;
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
  const offersRecords = () => (desk?.shelf.records.length ?? 0) > 1;
  const busy = () => go.ariaDisabled === "true";
  const advise = (text: string, warn = false) => {
    say(advice, escape(text));
    advice.dataset.warn = String(warn);
  };
  const proven = () => picked(records) !== "none";
  const tier = () => desk?.shelf.records.find((r) => r.value === picked(records))?.label ?? "";

  /** The buyer's side of the token in the form. */
  const preview = (done: boolean) => {
    $("#out-name").innerHTML = `${escape(name.value.trim() || "No name yet")} <i>${escape(symbol.value.trim())}</i>`;
    say($("#out-rec"), !done ? "Record not attached yet" : proven() ? `<span class="proof">${escape(tier())}, proven</span>` : "No record shown");
    say($("#out-buy"), done ? "Buying is open" : "Buying is closed");
    gsap.to("#out .coat", { clipPath: `inset(0 0 ${done && proven() ? 0 : 100}% 0)`, duration: calm ? 0 : 0.9, ease: "power2.inOut" });
  };
  const refresh = () => {
    const gate = desk?.gate;
    const typed = { name: name.value.trim(), symbol: symbol.value.trim() };
    const before = backend.launchedBefore(picked(wallets));
    const pending = backend.pending(picked(wallets));
    const resumes = pending?.name === typed.name && pending.symbol === typed.symbol;
    if (gate) advise("");
    else if (!typed.name || !typed.symbol) advise("Give your token a name and a symbol to go on");
    else if (resumes) advise(`${pending.name} was created, but nobody can buy it before its record is attached. Finish that step`, true);
    else if (proven() && before) advise("This wallet already launched a token here, so buyers can link the two. Switch to a new account in your wallet", true);
    else if (proven() && before === undefined) advise("We could not check whether this wallet launched before. If it did, buyers can link the two", true);
    else if (proven()) advise(`Buyers will see ${tier().toLowerCase()}. They will not see which launches earned it`);
    else advise("Buyers will see a creator with no record. Sell out the curve to earn tier 1");
    go.textContent = `${resumes ? "Finish launching" : "Launch"} ${typed.name || "your token"}`;
    go.disabled = !typed.name || !typed.symbol || !picked(wallets) || Boolean(gate);
    const steps = proven()
      ? ["Create the token", "Prove the record", "Attach the proof"]
      : ["Create the token", "Make a new key", "Start a first record"];
    calls.innerHTML = steps.map((title) => `<li><i>${tick}</i><span>${title}</span><span></span></li>`).join("");
    preview(false);
  };

  /** What the wallet launched last. It comes from the chain, so it is still here after a reload. */
  const drawLast = (last?: LaunchCard) => {
    const box = $("#last");
    box.hidden = !last;
    if (!last) return;
    const open = Object.assign(document.createElement("a"), { className: "btn", href: `?token=${last.id}#check`, textContent: `Open ${last.name}` });
    const text = document.createElement("p");
    box.replaceChildren(text, open, copyLink(last.id, "Copy link for buyers"));
    if (opened === undefined) {
      text.textContent = `Your last launch: ${last.name} ${last.symbol}. Once it sells out, open it and settle it to earn your next record`;
      return;
    }
    text.textContent = `${last.name} is open for buyers. Send them the link, and save the new record key, because nobody can restore it`;
    const save = copyKey(opened, "Copy record key");
    save.className = "link";
    box.append(save);
  };

  const draw = (hadRecords: boolean) => {
    const ready = Boolean(desk?.shelf.wallets.length);
    $("#mode").textContent = backend.mode;
    // Nothing to fill in before there is a wallet to launch from.
    fields.hidden = $("#out").hidden = !ready;
    $("#example").hidden = ready;
    form.dataset.step = ready ? "launch" : "wallet";
    drawGate($("#gate"), opened === undefined ? desk?.gate : undefined, () => reload(), reason);
    if (!desk) return;
    drawLast(desk.shelf.launches.find(({ yours }) => yours));
    fill(wallets, desk.shelf.wallets);
    // A first record is what the visitor was working towards, so it is picked for them.
    if (opened !== undefined) return;
    fill(records, desk.shelf.records, hadRecords || desk.shelf.records.length < 2);
    const pending = ready && !busy() ? backend.pending(picked(wallets)) : undefined;
    if (pending) [name.value, symbol.value] = [pending.name, pending.symbol];
    // A running launch keeps its steps and its preview.
    if (!busy()) refresh();
  };

  const restart = () => {
    if (opened !== undefined) {
      opened = undefined;
      draw(false);
    }
    refresh();
  };

  const draft = loadDraft();
  if (draft) [name.value, symbol.value] = [draft.name, draft.symbol];
  for (const group of [wallets, records]) group.addEventListener("change", restart);
  for (const field of [name, symbol]) {
    field.addEventListener("input", () => {
      saveDraft({ name: name.value, symbol: symbol.value });
      restart();
    });
  }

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
        const { id, closing, key } = await backend.launch(order, report);
        opened = key;
        saveDraft({ name: "", symbol: "" });
        preview(true);
        advise(closing);
        await reload(id);
        $("#last").focus({ preventScroll: true });
        $("#order").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      },
      (error) => {
        report(reached, "failed", "Stopped here");
        advise(`${reason(error)}${reached > 0 ? " Press the button again to go on from here" : ""}`, true);
      },
    ).finally(() => {
      inputs.forEach((field) => (field.disabled = false));
      if (opened !== undefined) {
        // The same press must not launch the same token twice. Another name brings the button back.
        go.textContent = `${order.name} is open for buyers`;
        go.disabled = true;
      }
      finished();
    });
  });

  return {
    busy,
    /** New data. Without it the old data leaves the screen. */
    update(next?: Desk) {
      const hadRecords = offersRecords();
      if (!next) opened = undefined;
      desk = next;
      draw(hadRecords);
    },
  };
}
