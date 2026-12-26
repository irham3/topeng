/** One record from the launch that earned it to the launch that shows it, with the rows the chain kept. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";
import { calm } from "./env.ts";
import { run, sent } from "./testnet-run.ts";
import { $, number, say, short } from "./ui.ts";

interface Step {
  title: string;
  text: string;
  plate?: [string, string];
  /** What the chain recorded in this step, and the transaction that did it. */
  rows: [string, string][];
}
const STEPS: Step[] = [
  {
    title: "Three launches sell out",
    text: "Barong, Rangda and Gecul sold out. Topeng gave each creator a tier 1 record, and the three records look the same",
    rows: [
      ["Barong, tier 1 record", "Barong: settle"],
      ["Rangda, tier 1 record", "Rangda: settle"],
      ["Gecul, tier 1 record", "Gecul: settle"],
    ],
  },
  {
    title: "You prove you hold one",
    text: "Your browser makes a proof that one of the three is yours. It says the tier and does not say which. Until it is attached, nobody can buy",
    plate: ["One of these three is mine", `Proof of ${number(run.proof.bytes)} bytes`],
    rows: [
      ["Arjuna created", "Arjuna: create"],
      ["Early buy refused", "refused: buy before attach"],
    ],
  },
  {
    title: "Buyers see the proof",
    text: "The proof lands on Arjuna, launched from a new wallet. Buyers read tier 1, proven, and buying opens",
    plate: ["Arjuna, tier 1 proven", "Buying is open"],
    rows: [["Tier 1 proof accepted", "Arjuna: attach the proof"]],
  },
  {
    title: "The record grows",
    text: "Arjuna sold out too, so its creator gets a tier 2 record. The old one is used up and cannot be shown again",
    plate: ["Next record, tier 2", "Ready for another launch"],
    rows: [
      ["Arjuna sold out", "Arjuna: buy the whole curve"],
      ["Arjuna, tier 2 record", "Arjuna: settle"],
      ["Second use refused", "refused: same record twice"],
    ],
  },
];
/** Timeline seconds at which each step begins, and where its button lands. */
const BEGINS = [0, 0.55, 1.95, 3];
const LANDS = [0, 1.75, 2.8];
const SCROLL = 2600;

function choreograph(rows: HTMLElement[][]) {
  const feet = { transformOrigin: "50% 100%" };
  gsap.set(".hero-m", { yPercent: 40, scale: 0.55, autoAlpha: 0, ...feet });
  gsap.set("#plate", { autoAlpha: 0, y: 24 });
  gsap.set(rows.slice(1).flat(), { autoAlpha: 0, x: 26 });
  const line = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut", duration: 0.7 } });
  const write = (step: number, start: number) =>
    line.to(rows[step]!, { autoAlpha: 1, x: 0, duration: 0.3, stagger: 0.12, ease: "power2.out" }, start);
  const lacquer = (rest: number, start: number, duration: number) =>
    line.to(".hero-m .coat", { clipPath: `inset(0 0 ${rest}% 0)`, ease: "none", duration }, start);

  line
    .to(".m figcaption", { opacity: 0, duration: 0.3 }, 0.35)
    .to(".m0", { xPercent: 26, scale: 0.8, y: "-6%", ...feet }, 0.5)
    .to(".m1", { scale: 0.8, ...feet }, 0.5)
    .to(".m2", { xPercent: -26, scale: 0.8, ...feet }, 0.5)
    .to(".m0 img,.m1 img,.m2 img", { filter: "drop-shadow(5px 12px 11px #0b0a0999) brightness(.52)" }, 0.5)
    .to(".hero-m", { yPercent: 0, scale: 0.86, autoAlpha: 1 }, 0.6)
    .to("#plate", { autoAlpha: 1, y: 0, duration: 0.3 }, 1.05);
  lacquer(48, 1, 0.6);
  write(1, 0.7);
  line.to(".hero-m", { scale: 1 }, 2).to(".m0", { xPercent: -8 }, 2).to(".m2", { xPercent: 8 }, 2);
  lacquer(0, 2, 0.55);
  write(2, 2.15);
  line.to(".hero-m", { scale: 0.8 }, 3.05);
  lacquer(100, 3.05, 0.6);
  write(3, 3.15);
  return line.to({}, { duration: 0.35 });
}

export function startFollow(lenis?: Lenis) {
  const list = $("#rows");
  const steps = $("#steps");
  list.innerHTML = STEPS.flatMap(({ rows }) => rows)
    .map(([text, name]) => {
      const { hash, url } = sent(name);
      return `<li><span class="r">${text}</span><a href="${url}" target="_blank" rel="noopener">${short(hash)}</a></li>`;
    })
    .join("");
  steps.innerHTML = STEPS.map(({ title }) => `<button type="button">${title}</button>`).join("");
  const items = [...list.children] as HTMLElement[];
  const buttons = [...steps.children] as HTMLElement[];
  const line = choreograph(STEPS.map(({ rows }) => items.splice(0, rows.length)));

  let at = -1;
  const enter = (step: number) => {
    if (step === at) return;
    at = step;
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === step)));
    say($("#step-text"), STEPS[step]!.text);
    const { plate } = STEPS[step]!;
    if (!plate) return;
    $("#plate b").textContent = plate[0];
    $("#plate span").textContent = plate[1];
  };
  line.eventCallback("onUpdate", () => enter(BEGINS.filter((start) => line.time() >= start).length - 1));
  enter(0);

  const landing = (step: number) => LANDS[step] ?? line.duration();
  if (calm || !lenis) {
    buttons.forEach((b, i) => b.addEventListener("click", () => void line.time(landing(i))));
    return;
  }
  const nav = $(".nav");
  const pin = ScrollTrigger.create({
    trigger: ".follow",
    start: () => `top ${nav.offsetHeight}px`,
    end: `+=${SCROLL}`,
    pin: true,
    scrub: 0.5,
    animation: line,
    invalidateOnRefresh: true,
  });
  buttons.forEach((b, i) =>
    b.addEventListener("click", () =>
      lenis.scrollTo(pin.start + (pin.end - pin.start) * Math.min(0.995, landing(i) / line.duration()), { duration: 1.1 }),
    ),
  );
  gsap.from(".m0 img,.m1 img,.m2 img", {
    yPercent: -26,
    opacity: 0,
    duration: 0.7,
    stagger: 0.1,
    ease: "power3.out",
    scrollTrigger: { trigger: ".bench", start: "top 78%", once: true },
  });
}
