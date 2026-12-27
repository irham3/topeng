/** The record keys in this browser. They belong to the browser, so they can be copied without a wallet. */
import type { Gate, KeyRow, Reason } from "./backend.ts";
import bone from "./img/bone.webp";
import { once } from "./once.ts";
import { $, copies } from "./ui.ts";
import { drawGate } from "./wallet-view.ts";

/** `what` is the word on the button until it worked. */
export function copyKey(secret: bigint, what: string) {
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: what });
  copies(button, () => String(secret));
  return button;
}

function stateOf({ tier, used }: KeyRow, ready: boolean) {
  if (!ready) return { label: "Saved key", copy: "Copy a saved key" };
  if (tier) return { label: `Tier ${tier}, ready`, copy: `Copy the tier ${tier} key` };
  if (used) return { label: "Used", copy: "Copy the used key" };
  return { label: "No record yet. It gets one when its launch sells out and is settled", copy: "Copy the waiting key" };
}

function drawKey(key: KeyRow, ready: boolean) {
  const item = document.createElement("li");
  const { label, copy } = stateOf(key, ready);
  const ending = `Key ending in ${String(key.secret).slice(-4)}`;
  const button = copyKey(key.secret, "Copy key");
  button.setAttribute("aria-label", copy);
  const mask = Object.assign(document.createElement("img"), { src: bone, alt: "", width: 34, height: 46 });
  const text = Object.assign(document.createElement("span"), { textContent: label });
  text.append(Object.assign(document.createElement("small"), { textContent: ending }));
  item.append(mask, text, button);
  return item;
}

interface Hooks {
  reason: Reason;
  importKey: (text: string) => bigint;
  /** Reads the chain, then says what the keys own. */
  reload: () => Promise<void>;
}

export function startKeys({ reason, importKey, reload }: Hooks) {
  const list = $("#keys");
  const form = $<HTMLFormElement>("#import-form");
  const saved = $<HTMLInputElement>("#import-key");
  let shown: KeyRow[] = [];
  let known = false;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = $("#import-note");
    void once(
      $("#import"),
      async () => {
        const added = importKey(saved.value.trim());
        saved.value = "";
        saved.ariaInvalid = "false";
        note.textContent = "Reading your records";
        await reload();
        const row = known ? shown.find(({ secret }) => secret === added) : undefined;
        if (row?.tier) note.innerHTML = `Added. It holds a tier ${row.tier} record. Now <a href="#launch">launch a token</a> with it`;
        else if (row?.used) note.textContent = "Added, but its record was already used on a launch";
        else note.textContent = "Added. No record belongs to it yet, so check that you copied the whole key, and that its launch was settled";
      },
      (error) => {
        note.textContent = reason(error);
        saved.ariaInvalid = "true";
      },
    );
  });
  return (keys: KeyRow[], ready: boolean, gate?: Gate) => {
    [shown, known] = [keys, ready];
    form.hidden = !ready;
    drawGate($("#keys-gate"), gate && { ...gate, text: gate.textForKeys ?? gate.text }, reload, reason);
    list.replaceChildren(...keys.map((key) => drawKey(key, ready)));
    if (!keys.length) list.innerHTML = `<li><img src="${bone}" alt="" width="34" height="46"><span>None in this browser yet. Your first launch makes one</span></li>`;
  };
}
