/** One job on the screen at a time. The address says which, so links, reload and Back work. */
import { $ } from "./ui.ts";

const VIEWS = ["check", "prove", "launch", "keys"] as const;
export type View = (typeof VIEWS)[number];

const asView = (hash: string) => VIEWS.find((view) => `#${view}` === hash);

export function startViews(shown: (view: View) => void) {
  const links = [...document.querySelectorAll<HTMLAnchorElement>("#views a")];
  const show = (view: View) => {
    for (const other of VIEWS) $(`#view-${other}`).hidden = other !== view;
    for (const link of links) {
      if (link.hash === `#${view}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    document.title = `${$(`#view-${view} h2`).textContent}, Topeng`;
    shown(view);
  };
  addEventListener("hashchange", () => {
    // An empty hash is the bare /app. Any other unknown one, such as the skip link, stays on the open view.
    const view = location.hash ? asView(location.hash) : "check";
    if (!view) return;
    show(view);
    scrollTo(0, 0);
    $(`#view-${view} h2`).focus({ preventScroll: true });
  });
  show(asView(location.hash) ?? "check");
}
