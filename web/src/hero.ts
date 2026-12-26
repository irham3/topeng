/** The first screen: choose a wallet, and see what a buyer can learn from it. */
import { animate, stagger } from "motion";
import { calm, webgl } from "./env.ts";
import bust from "./img/bust.webp";
import bustNew from "./img/bust-new.webp";
import bustOld from "./img/bust-old.webp";
import type { Origin, Stage } from "./stage.ts";
import { run } from "./testnet-run.ts";
import { $, choose, EASE, say, short } from "./ui.ts";

const NAMES = ["Barong", "Rangda", "Gecul"];
const CREATOR = `<code>${short(run.provenLaunch.creator)}</code>`;

interface View {
  verdict: string;
  because: string;
  facts: [string, string][];
  keyTitle: string;
  keyNote: string;
  still: string;
}
const VIEWS: Record<Origin, View> = {
  old: {
    verdict: "Every past launch is on show",
    because: "The wallet carries its whole history, the good and the bad",
    facts: [
      ["Track record", "3 launches sold out"],
      ["Earlier launches", NAMES.join(", ")],
      ["Creator", "Known wallet"],
    ],
    keyTitle: "Your old wallet, public to all",
    keyNote: "Example: one wallet made all three, open to anyone",
    still: bustOld,
  },
  new: {
    verdict: "Nothing to judge you by",
    because: "The past is hidden, and three sold-out launches with it",
    facts: [
      ["Track record", "None shown"],
      ["Earlier launches", "Unknown"],
      ["Creator", CREATOR],
    ],
    keyTitle: "Your records, unused",
    keyNote: "Three sold-out launches that buyers cannot see",
    still: bustNew,
  },
  topeng: {
    verdict: "One sold-out launch, proven",
    because: "Which one stays hidden. It could be any of three",
    facts: [
      ["Track record", '<span class="proof">Tier 1, proven</span>'],
      ["Earlier launches", `1 of ${NAMES.join(", ")}`],
      ["Creator", CREATOR],
    ],
    keyTitle: "Which record is yours? Pick one",
    keyNote: "This stays in your browser",
    still: bust,
  },
};

export function startHero() {
  const canvas = $<HTMLCanvasElement>("#stage");
  const picture = $<HTMLImageElement>("#still");
  const facts = [...document.querySelectorAll<HTMLElement>("#facts dd")];
  const pick = $("#pick");
  const note = $("#key-note");
  const pause = $<HTMLButtonElement>("#pause");
  let stage: Stage | undefined;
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
  const show = (next: Origin) => {
    origin = next;
    const view = VIEWS[next];
    say($("#verdict"), view.verdict);
    say($("#because"), view.because);
    say($("#key-title"), view.keyTitle);
    say(note, view.keyNote);
    facts.forEach((cell, i) => say(cell, view.facts[i]![1]));
    drawNames();
    stage?.set(next);
    if (!stage) picture.src = view.still;
  };

  pick.addEventListener("click", (event) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    const buttons = [...pick.children];
    mine = buttons.indexOf(button);
    choose(buttons, button);
    say(note, `You picked ${NAMES[mine]}. The buyer's page did not change`);
    if (!calm) void animate($("#buyer"), { scale: [1, 1.018, 1] }, { duration: 0.45, ease: "easeInOut" });
    stage?.nudge();
  });
  for (const input of document.querySelectorAll<HTMLInputElement>("[name=from]")) {
    input.addEventListener("change", () => show(input.value as Origin));
    // A browser may bring back the last choice when the page is reloaded.
    if (input.checked) origin = input.value as Origin;
  }
  pause.addEventListener("click", () => {
    const still = !!stage?.pause();
    pause.textContent = still ? "Play motion" : "Pause motion";
    pause.setAttribute("aria-pressed", String(still));
  });
  if (!calm) void animate("#buyer,#key", { y: [36, 0], opacity: [0, 1] }, { delay: stagger(0.14, { startDelay: 0.1 }), duration: 0.8, ease: EASE });

  if (!webgl()) return show(origin);
  drawNames();
  import("./stage.ts")
    .then(({ startStage }) => {
      stage = startStage(canvas, $("#spot"));
      picture.hidden = true;
      pause.hidden = calm;
      canvas.addEventListener("webglcontextlost", () => {
        stage = undefined;
        canvas.hidden = pause.hidden = true;
        picture.hidden = false;
        show(origin);
      });
    })
    .catch((error: unknown) => console.warn("The mask stays a picture:", error))
    .finally(() => show(origin));
}
