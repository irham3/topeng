import { animate } from "motion";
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

export const lockText = (seconds: number) => (seconds > 0 ? `${Math.ceil(seconds / 3600)} more hours` : "Over");

/** Text that changes slides up into place. Opacity stays at 1 so contrast never drops. */
export function say(target: HTMLElement, html: string) {
  target.innerHTML = html;
  if (!calm) void animate(target, { y: [14, 0] }, { type: "spring", stiffness: 420, damping: 28 });
}

/** Every wooden button gives under the finger. */
export function press(button: HTMLElement) {
  if (calm) return;
  const spring = { type: "spring", stiffness: 700, damping: 24 } as const;
  button.addEventListener("pointerdown", () => void animate(button, { y: 4, scale: 0.98 }, spring));
  for (const end of ["pointerup", "pointerleave"]) button.addEventListener(end, () => void animate(button, { y: 0, scale: 1 }, spring));
}
