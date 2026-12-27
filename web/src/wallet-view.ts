/** The wallet in the header, and the panel that asks for the next step. */
import type { Gate, Reason, Standing } from "./backend.ts";
import { once } from "./once.ts";
import { $ } from "./ui.ts";

const text = (tag: string, words: string) => Object.assign(document.createElement(tag), { textContent: words });

/** One missing thing at a time, with the button that fixes it. */
export function drawGate(box: HTMLElement, gate: Gate | undefined, done: () => Promise<void>, reason: Reason) {
  box.hidden = !gate;
  if (!gate) return box.replaceChildren();
  const { label, act, also } = gate;
  const words = text("p", gate.text);
  box.replaceChildren(words, stepButton(label, act, done, (error) => (words.textContent = reason(error))));
  if (also) box.append(Object.assign(document.createElement("a"), { href: also.url, target: "_blank", rel: "noopener", textContent: also.label }));
}

function stepButton(label: string, act: Gate["act"], done: () => Promise<void>, failed: (error: unknown) => void) {
  if (typeof act === "string") {
    return Object.assign(document.createElement("a"), { className: "btn", href: act, target: "_blank", rel: "noopener", textContent: label });
  }
  const button = Object.assign(document.createElement("button"), { className: "btn", type: "button", textContent: label });
  button.addEventListener("click", () => {
    void once(
      button,
      async () => {
        await act();
        await done();
      },
      failed,
    );
  });
  return button;
}

export interface BarActions {
  done: () => Promise<void>;
  disconnect: () => Promise<void>;
  failed: (error: unknown) => void;
}

/** Network, account, balance and the way out. Without an account it holds the connect button. */
export function drawBar({ account, gate }: Standing, { done, disconnect, failed }: BarActions) {
  const bar = $("#wallet");
  bar.ariaBusy = "false";
  if (!account) {
    // Without a wallet in this browser there is nothing to connect, so the panel explains what to install.
    const connect =
      gate && typeof gate.act !== "string"
        ? stepButton(gate.label, gate.act, done, failed)
        : Object.assign(document.createElement("a"), { className: "btn", href: "#launch", textContent: "Connect wallet" });
    return bar.replaceChildren(connect);
  }
  const facts = document.createElement("p");
  facts.append(text("span", account.network), text("b", account.label), ...(account.funds ? [text("span", account.funds)] : []));
  const fix = !account.funds && gate ? [stepButton(gate.label, gate.act, done, failed)] : [];
  const leave = Object.assign(document.createElement("button"), { type: "button", className: "leave", textContent: "Disconnect" });
  leave.addEventListener("click", () => void once(leave, disconnect, failed));
  bar.replaceChildren(facts, ...fix, leave);
}
