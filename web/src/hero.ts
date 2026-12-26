/** The first screen: choose a wallet, and see what a buyer can learn from it. */
import { animate, stagger } from "motion";
import { calm } from "./env.ts";
import { startMask, type Origin } from "./mask-view.ts";
import { run } from "./testnet-run.ts";
import { $, choose, EASE, say, short } from "./ui.ts";

const NAMES = ["Barong", "Rangda", "Gecul"];
const CREATOR = `<code>${short(run.provenLaunch.creator)}</code>`;
const RUN = "From our run on BSC testnet";

interface View {
  verdict: string;
  because: string;
  facts: [string, string][];
  keyTitle: string;
  keyNote: string;
  source: string;
}
const VIEWS: Record<Origin, View> = {
  old: {
    verdict: "Every past launch is on show",
    because: "Good and bad, for anyone to read",
    facts: [
      ["Track record", "3 launches sold out"],
      ["Earlier launches", NAMES.join(", ")],
      ["Creator", "Known wallet"],
    ],
    source: "An example, not a real wallet",
    keyTitle: "Three launches, one wallet",
    keyNote: "Anyone can look them up",
  },
  new: {
    verdict: "Nothing to judge you by",
    because: "Your three sold-out launches are hidden too",
    facts: [
      ["Track record", "None shown"],
      ["Earlier launches", "Unknown"],
      ["Creator", CREATOR],
    ],
    source: RUN,
    keyTitle: "Your three launches",
    keyNote: "Buyers cannot see them",
  },
  topeng: {
    verdict: "One sold-out launch, proven",
    because: "Which one stays hidden. It could be any of three",
    facts: [
      ["Track record", '<span class="proof">Tier 1, proven</span>'],
      ["Earlier launches", `1 of ${NAMES.join(", ")}`],
      ["Creator", CREATOR],
    ],
    source: RUN,
    keyTitle: "Which record is yours? Pick one",
    keyNote: "This stays in your browser",
  },
};

export function startHero() {
  const mask = startMask();
  const from = $(".from");
  const facts = [...document.querySelectorAll<HTMLElement>("#facts dd")];
  const pick = $("#pick");
  const note = $("#key-note");
  let origin: Origin = "topeng";
  let mine = 1;

  /** Names can be picked only when there is a record to hide. */
  const drawNames = () => {
    const live = origin === "topeng";
    if (pick.childElementCount && (pick.firstElementChild!.tagName === "BUTTON") === live) return;
    pick.innerHTML = NAMES.map((name, i) =>
      live ? `<button type="button" aria-pressed="${i === mine}">${name}</button>` : `<span>${name}</span>`,
    ).join("");
  };
  const show = (next: Origin, instant?: boolean) => {
    origin = next;
    const view = VIEWS[next];
    say($("#verdict"), view.verdict);
    say($("#because"), view.because);
    say($("#source-note"), view.source);
    say($("#key-title"), view.keyTitle);
    say(note, view.keyNote);
    facts.forEach((cell, i) => say(cell, view.facts[i]![1]));
    drawNames();
    mask.set(next, instant);
  };

  pick.addEventListener("click", (event) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    const buttons = [...pick.children];
    mine = buttons.indexOf(button);
    choose(buttons, button);
    say(note, `You picked ${NAMES[mine]}. The buyer's page did not change`);
    if (!calm) void animate($("#buyer"), { scale: [1, 1.018, 1] }, { duration: 0.45, ease: "easeInOut" });
  });
  for (const input of document.querySelectorAll<HTMLInputElement>("[name=from]")) {
    input.addEventListener("change", () => show(input.value as Origin));
    // A browser may bring back the last choice when the page is reloaded.
    if (input.checked) origin = input.value as Origin;
  }
  // The frames of the mask coming off are fetched only once someone reaches for the choice.
  for (const reach of ["pointerenter", "focusin", "touchstart"]) from.addEventListener(reach, () => void mask.load(), { once: true, passive: true });
  if (!calm) void animate("#buyer,#key", { y: [24, 0], opacity: [0, 1] }, { delay: stagger(0.12, { startDelay: 0.1 }), duration: 0.7, ease: EASE });
  show(origin, true);
}
