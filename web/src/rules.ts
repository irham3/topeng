/** What the contracts refuse, and what they cannot help with. */
import { animate } from "motion";
import { calm } from "./env.ts";
import bone from "./img/bone.webp";
import { run, sent } from "./testnet-run.ts";
import { $, arrive, choose, EASE, number, say, short, tick } from "./ui.ts";

/** In the order of `run.refusals`. */
const ATTEMPTS = [
  {
    title: "Buy before the creator shows a record",
    aim: "Snipe the token in its first block",
    call: "core.buyByBudget(arjuna, …)",
    answer: "Nobody can buy yet. The trade module keeps the curve shut until the creator attaches a record or starts a first one",
  },
  {
    title: "Show the same record twice",
    aim: "One good launch, reused on many tokens",
    call: "registry.attachProven(srikandi, …)",
    answer: "The marker from the first use is already stored. One record backs one open launch at a time",
  },
  {
    title: "Prove a tier that only you are in",
    aim: "Tier 2 had a single record",
    call: "registry.attachProven(srikandi, …)",
    answer: "A crowd of one hides nobody, so the registry asks for at least 3 unused records at a tier",
  },
];

export function startCheats() {
  const tries = $("#tries");
  const answer = $("#term");
  tries.innerHTML = ATTEMPTS.map(
    ({ title, aim }, i) => `<button type="button" aria-pressed="${!i}"><b>${title}</b><span>${aim}</span></button>`,
  ).join("");
  const buttons = [...tries.children];
  const show = (i: number) => {
    const { what, reason } = run.refusals[i]!;
    const { gas, hash, url } = sent(what);
    answer.innerHTML =
      `<div class="c">$ send ${ATTEMPTS[i]!.call}</div><div class="c">BSC testnet, chain ${run.chainId}</div><div class="err">Refused</div>` +
      `<p class="w">${ATTEMPTS[i]!.answer}</p>` +
      `<div class="t"><span>${reason}</span><span>${number(gas)} gas</span><a href="${url}" target="_blank" rel="noopener">${short(hash)}</a></div>`;
  };
  buttons.forEach((button, i) =>
    button.addEventListener("click", () => {
      choose(buttons, button);
      show(i);
      arrive(answer.children, { x: -14 });
    }),
  );
  show(0);
}

const HABITS = [
  {
    habit: "I paid for the new wallet from my old one",
    verdict: "Linked",
    why: "A transfer between the two wallets is public. The proof cannot hide it",
  },
  { habit: "I reused a name, artwork or social account", verdict: "Linked", why: "Buyers can match those without reading the chain" },
  {
    habit: "I launched right after my last one sold out",
    verdict: "Narrower",
    why: "The newest record at the tier becomes the likely one, so the others hide you less",
  },
];
const MOST = 24;
const FEWEST = run.contracts.minSet;

function verdict(crowd: number, habit?: (typeof HABITS)[number]): [string, string] {
  if (crowd < FEWEST) return ["Refused", `${crowd === 1 ? "One record is" : "Two records are"} too few to hide in. The contract asks for ${FEWEST}`];
  if (habit) return [habit.verdict, habit.why];
  return [
    `1 in ${crowd}`,
    `A buyer's best guess at your record${crowd === 3 ? ". This is the size our testnet launch had" : ", if the others belong to other people"}`,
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
