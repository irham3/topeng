/** The record keys in this browser. They belong to the browser, so they can be copied without a wallet. */
import type { Gate, KeyRow, Reason } from "./backend.ts";
import bone from "./img/bone.webp";
import { once } from "./once.ts";
import { $ } from "./ui.ts";
import { drawGate } from "./wallet-view.ts";

function stateOf({ tier }: KeyRow, ready: boolean) {
  if (!ready) return { label: "Saved key", copy: "Copy a saved key" };
  if (tier) return { label: `Tier ${tier}, ready`, copy: `Copy the tier ${tier} key` };
  return { label: "Waiting to settle, or used", copy: "Copy the waiting or used key" };
}

function drawKey(key: KeyRow, ready: boolean) {
  const item = document.createElement("li");
  const { label, copy } = stateOf(key, ready);
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy key" });
  button.setAttribute("aria-label", copy);
  button.addEventListener("click", () => {
    navigator.clipboard.writeText(String(key.secret)).then(
      () => (button.textContent = "Copied"),
      () => (button.textContent = "Copy failed"),
    );
  });
  const mask = Object.assign(document.createElement("img"), { src: bone, alt: "", width: 34, height: 46 });
  item.append(mask, Object.assign(document.createElement("span"), { textContent: label }), button);
  return item;
}

interface Hooks {
  reason: Reason;
  importKey: (text: string) => void;
  reload: () => Promise<void>;
}

export function startKeys({ reason, importKey, reload }: Hooks) {
  const list = $("#keys");
  const form = $<HTMLFormElement>("#import-form");
  const saved = $<HTMLInputElement>("#import-key");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = $("#import-note");
    void once(
      $("#import"),
      async () => {
        importKey(saved.value.trim());
        saved.value = "";
        saved.ariaInvalid = "false";
        note.textContent = "Added";
        await reload();
      },
      (error) => {
        note.textContent = reason(error);
        saved.ariaInvalid = "true";
      },
    );
  });
  return (keys: KeyRow[], ready: boolean, gate?: Gate) => {
    form.hidden = !ready;
    drawGate($("#keys-gate"), gate && { ...gate, text: gate.textForKeys ?? gate.text }, reload, reason);
    list.replaceChildren(...keys.map((key) => drawKey(key, ready)));
    if (!keys.length) list.innerHTML = `<li><img src="${bone}" alt="" width="34" height="46"><span>None in this browser yet. Your first launch makes one</span></li>`;
  };
}
