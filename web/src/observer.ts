import { enter } from "./motion.ts";

type View = "open" | "topeng";

/** The same launch, read by a buyer with and without Topeng. */
export function startObserver(root: HTMLElement): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>(".switch button")];
  const values = [...root.querySelectorAll<HTMLElement>("dd[data-open]")];
  const status = root.querySelector("#ledger-status");

  const show = (view: View, animate: boolean): void => {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    root.dataset.view = view;
    for (const value of values) {
      const next = value.dataset[view] ?? "";
      if (value.textContent === next) continue;
      value.textContent = next;
      value.classList.toggle("hidden-value", next === "Hidden");
      if (animate) enter(value);
    }
  };

  for (const button of buttons) {
    button.addEventListener("click", () => {
      const view = button.dataset.view as View;
      show(view, true);
      if (status) status.textContent = view === "topeng" ? "Showing what Topeng leaves visible." : "Showing a launch from a known wallet.";
    });
  }
  show("open", false);
}
