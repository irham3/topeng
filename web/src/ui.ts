import { animate, stagger } from "motion";
import checkIcon from "@phosphor-icons/core/bold/check-bold.svg?raw";
import { calm } from "./env.ts";

export const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
};
export const short = (value: string | bigint) => {
  const hex = typeof value === "bigint" ? `0x${value.toString(16)}` : value;
  return `${hex.slice(0, 8)}…${hex.slice(-5)}`;
};
/** For text from a chain or a form that ends up inside markup. */
export const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const number = (n: number) => n.toLocaleString("en-US");

export const lockText = (seconds: number) => (seconds > 0 ? `Locked, ${Math.ceil(seconds / 3600)} more hours` : "Free to move");

export const EASE = [0.22, 1, 0.36, 1] as const;
export const tick = checkIcon;

/** Text that changes slides up into place. Text that stays the same does not move. */
export function say(target: HTMLElement, html: string) {
  if (target.innerHTML === html) return;
  target.innerHTML = html;
  if (!calm) void animate(target, { y: [8, 0], opacity: [0.35, 1] }, { duration: 0.4, ease: EASE });
}

/** Things that arrive together, one shortly after the other. */
export function arrive(targets: Iterable<Element>, from: { x?: number; y?: number }, step = 0.08) {
  if (calm) return;
  const move = from.x === undefined ? { y: [from.y ?? 24, 0] } : { x: [from.x, 0] };
  void animate([...targets], { ...move, opacity: [0, 1] }, { delay: stagger(step), duration: 0.5, ease: EASE });
}

/** Marks one button of a group as the chosen one. */
export const choose = (buttons: Iterable<Element>, chosen: Element) => {
  for (const button of buttons) button.setAttribute("aria-pressed", String(button === chosen));
};

/** Copies on a press. Where the browser refuses, the text is shown to copy by hand. */
export function copies(button: HTMLElement, text: () => string, done = "Copied") {
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text());
      button.textContent = done;
    } catch (error) {
      console.warn("The browser refused to copy", error);
      prompt("Your browser did not allow copying. Copy it from here", text());
    }
  });
}
