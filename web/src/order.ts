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
  /** What launching costs, as an amount of test BNB. */
  fee?: string;
}

interface Hooks {
  reason: Reason;
  /** Reloads the page's data. After a launch it gets the new token. */
  reload: (token?: string) => Promise<void>;
  /** A launch ended, well or not. */
  finished: (outcome: string) => void;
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
  const cost = $("#cost");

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
  const label = () => {
    const typed = [name.value.trim(), symbol.value.trim()] as const;
    go.textContent = `${backend.pending(picked(wallets), ...typed) ? "Finish launching" : "Launch"} ${typed[0] || "your token"}`;
  };
  /** The page was closed after the button was pressed, and no token came of it. */
  let halted = loadDraft()?.started ?? false;
  const refresh = () => {
    const gate = desk?.gate;
    const typed = { name: name.value.trim(), symbol: symbol.value.trim() };
    const before = backend.launchedBefore(picked(wallets));
    const resumes = backend.pending(picked(wallets), typed.name, typed.symbol);
    if (gate) advise("");
    else if (!typed.name || !typed.symbol) advise("Give your token a name and a symbol to go on");
    else if (resumes) advise(`${typed.name} is started, but nobody can buy it before its last step is done. Nothing is paid twice`, true);
    else if (proven() && before) advise("This wallet launched here before, so buyers would link that launch to this one. Switch to a new account in your wallet, and the record comes with you", true);
    else if (proven() && before === undefined) advise("We could not check whether this wallet launched before. If it did, buyers can link the two", true);
    else if (proven() && !halted) advise(`Buyers will see ${tier().toLowerCase()}. They will not see which launches earned it`);
    else if (halted) advise("Your last try stopped before a token was created. Press the button to go on");
    else advise("Buyers will see a creator with no record. Sell out this launch to earn your first one");
    label();
    const fee = desk?.fee;
    cost.hidden = Boolean(gate) || !fee;
    cost.textContent = resumes
      ? `Your wallet asks once more. The fee is about ${fee} tBNB, which is test money`
      : `Your wallet asks twice. The fees are about ${fee} tBNB, which is test money. A token cannot be deleted once it exists`;
    go.disabled = !typed.name || !typed.symbol || !picked(wallets) || Boolean(gate);
    const steps = proven()
      ? ["Prove the record", "Create the token", "Attach the proof"]
      : ["Make a record key", "Create the token", "Open it for buyers"];
    calls.innerHTML = steps.map((title) => `<li><i>${tick}</i><span>${title}</span><span></span></li>`).join("");
    preview(false);
  };

  /** What the wallet launched last. It comes from the chain, so it is still here after a reload. */
  const drawLast = (last?: LaunchCard) => {
    const box = $("#last");
    const left = desk?.shelf.wallets.length ? backend.elsewhere(picked(wallets)) : undefined;
    box.hidden = !last && !left;
    if (!last || (left && opened === undefined)) {
      const text = left && `${left.name} is not open for buyers yet. Switch your wallet to ${left.account}, which started it, to finish`;
      return box.replaceChildren(Object.assign(document.createElement("p"), { textContent: text ?? "" }));
    }
    const open = Object.assign(document.createElement("a"), { className: "btn", href: `?token=${last.id}#check`, textContent: `Open ${last.name}` });
    const text = document.createElement("p");
    box.replaceChildren(text, open, copyLink(last.id, "Copy link for buyers"));
    if (opened === undefined) {
      text.textContent = `Your last launch: ${last.name} ${last.symbol}. Once it sells out, open it and settle it to earn your next record`;
      return;
    }
    text.textContent = `${last.name} is open for buyers. Send them the link, and save the record key. It holds the record this launch can earn, and nobody can restore it`;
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
    fill(wallets, desk.shelf.wallets);
    drawLast(desk.shelf.launches.find(({ yours }) => yours));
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
      halted = false;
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
    go.textContent = `Launching ${order.name}`;
    advise("Keep this page open. If it closes, come back with the same wallet and go on from the same step");
    let outcome = "";
    saveDraft({ name: order.name, symbol: order.symbol, started: true });
    halted = false;
    void once(
      go,
      async () => {
        const { id, closing, key } = await backend.launch(order, report);
        opened = key;
        saveDraft({ name: "", symbol: "" });
        preview(true);
        outcome = closing;
        advise(closing);
        cost.hidden = true;
        await reload(id);
        $("#last").focus({ preventScroll: true });
        $("#order").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      },
      (error) => {
        report(reached, "failed", "Stopped here");
        const exists = backend.pending(order.wallet, order.name, order.symbol);
        saveDraft({ name: order.name, symbol: order.symbol });
        const why = reason(error);
        const untouched = reached || why.includes("Nothing was sent") ? "" : ", and nothing was sent";
        const next = exists
          ? `${order.name} is not lost. Press the button to go on from this step`
          : `No token was created${untouched}. Press the button to try again`;
        outcome = `${why}. ${next}`;
        advise(outcome, true);
        label();
      },
    ).finally(() => {
      inputs.forEach((field) => (field.disabled = false));
      if (opened !== undefined) {
        // The same press must not launch the same token twice. Another name brings the button back.
        go.textContent = `${order.name} is open for buyers`;
        go.disabled = true;
      }
      finished(outcome);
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
