/** What a proof cannot hide. */
import { animate } from "motion";
import { calm } from "./env.ts";
import bone from "./img/bone.webp";
import { run } from "./testnet-run.ts";
import { $, EASE, say, tick } from "./ui.ts";

const HABITS = [
  {
    habit: "Paid for it from my old wallet",
    verdict: "Linked",
    why: "That transfer is public",
  },
  { habit: "Reused a name or artwork", verdict: "Linked", why: "Buyers can match those" },
  {
    habit: "Launched right after a sell-out",
    verdict: "Narrower",
    why: "The newest record is the likely one",
  },
];
const MOST = 24;
const FEWEST = run.contracts.minSet;

function verdict(crowd: number, habit?: (typeof HABITS)[number]): [string, string] {
  if (crowd < FEWEST) return ["Refused", `${crowd === 1 ? "One record is" : "Two records are"} too few to hide in. The contract asks for ${FEWEST}`];
  if (habit) return [habit.verdict, habit.why];
  return [
    `1 in ${crowd}`,
    `A buyer's best guess, if the other records belong to other people`,
  ];
}

export function startHiding() {
  const range = $<HTMLInputElement>("#crowd");
  const habits = $("#habits");
  const view = $("#crowd-view");
  habits.innerHTML = HABITS.map(({ habit }) => `<label><input type="checkbox"><span><i>${tick}</i>${habit}</span></label>`).join("");
  view.innerHTML = Array.from({ length: MOST }, (_, i) => `<img src="${bone}" alt="" width="400" height="547"${i === 1 ? ' class="me"' : ""}>`).join(
    "",
  );
  const boxes = [...habits.querySelectorAll("input")];
  const masks = [...view.children] as HTMLElement[];
  let shown = MOST;

  const update = () => {
    const crowd = Number(range.value);
    const habit = HABITS[boxes.findIndex((box) => box.checked)];
    range.style.setProperty("--p", `${((crowd - 1) / (MOST - 1)) * 100}%`);
    $("#crowd-n").textContent = String(crowd);
    view.style.setProperty("--n", String(crowd <= 3 ? 3 : crowd <= 8 ? 4 : crowd <= 15 ? 5 : 8));
    view.dataset.bad = habit && crowd >= FEWEST ? "1" : "0";
    masks.forEach((mask, i) => {
      mask.hidden = i >= crowd;
      if (!calm && i >= shown && i < crowd) void animate(mask, { scale: [0.7, 1] }, { duration: 0.35, ease: EASE });
    });
    shown = crowd;
    const [headline, why] = verdict(crowd, habit);
    say($("#guess"), headline);
    say($("#guess-why"), why);
  };
  range.addEventListener("input", update);
  habits.addEventListener("change", update);
  update();
}
