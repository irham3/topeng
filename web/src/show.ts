/** One launch as a performance. The calls, refusals, gas and hashes come from the run on BSC testnet. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import bustOne from "./img/bust-one.webp";
import bustTwo from "./img/bust-two.webp";
import { sent } from "./testnet-run.ts";
import { $, number, press, say } from "./ui.ts";
import { calm } from "./env.ts";

const receipt = (call: string, step: string) => {
  const { gas, url } = sent(step);
  return `<code>${call}</code> used ${number(gas)} gas. <a href="${url}" target="_blank" rel="noopener">See it on BscScan</a>`;
};

export function startShow() {
  const actor = $<HTMLImageElement>("#actor");
  const note = $("#cue-note");
  const seats = $("#seats");
  const group = $(".cue-buttons");
  actor.src = bustOne;
  const across = innerWidth < 700 ? 9 : 18;
  const total = across * 3;
  seats.style.setProperty("--across", String(across));
  seats.innerHTML = Array.from({ length: total }, () => "<i><b></b></i>").join("");
  const heads = seats.querySelectorAll("b");

  const cues = [
    { id: "attach", name: "Attach the record" },
    { id: "buy", name: "Buy the curve" },
    { id: "settle", name: "Settle" },
  ] as const;
  group.innerHTML = cues.map((c) => `<button type="button" class="paddle" data-cue="${c.id}">${c.name}</button>`).join("");
  const buttons = [...group.querySelectorAll<HTMLButtonElement>("button")];
  let act = 0;
  const time = (t: number) => (calm ? 0 : t);

  const curtain = (open: number, duration: number) => {
    gsap.to(".curtain.left", { scaleX: 1 - open, duration: time(duration), ease: "power2.inOut" });
    gsap.to(".curtain.right", { scaleX: 1 - open, duration: time(duration), ease: "power2.inOut" });
  };
  const mark = () => {
    buttons.forEach((b, i) => {
      b.dataset.state = i < act ? "done" : i === act ? "next" : "later";
      b.textContent = i === 2 && act === 3 ? "Play it again" : cues[i]!.name;
    });
  };
  const refuse = (button: HTMLElement, text: string) => {
    if (!calm) gsap.fromTo(button, { x: -7 }, { x: 0, duration: 0.5, ease: "elastic.out(1.6,0.25)" });
    if (!calm) gsap.fromTo(".curtain", { skewX: 1.6 }, { skewX: 0, duration: 0.9, ease: "elastic.out(1.4,0.3)" });
    say(note, text);
  };
  const opening = () => {
    act = 0;
    actor.src = bustOne;
    gsap.to(heads, { yPercent: 110, duration: time(0.3) });
    curtain(0.12, 0.8);
    say(note, "The token exists, and nobody can buy it yet. Start with any call and see what the contracts answer.");
    mark();
  };

  buttons.forEach((button, i) => {
    press(button);
    button.addEventListener("click", () => {
      if (i === 2 && act === 3) return opening();
      if (i < act) return refuse(button, i === 0 ? "Refused. A launch takes one record, once." : "The curve already sold out. Settle comes next.");
      if (i > act) {
        return refuse(
          button,
          i === 1
            ? "Refused with <code>CoreErrBudgetNotExecutable</code>. No one can buy before the creator attaches a record."
            : "Refused with <code>NotSettleable</code>. The curve has to sell out first.",
        );
      }
      act++;
      mark();
      if (i === 0) {
        curtain(0.9, 1.5);
        if (!calm) gsap.fromTo(actor, { yPercent: 14 }, { yPercent: 0, duration: 1.3, ease: "power3.out" });
        say(note, `The curtain opens on a masked creator at tier 1. ${receipt("attachProven", "attach the proof")}`);
      } else if (i === 1) {
        gsap.to(heads, { yPercent: 0, duration: time(0.5), ease: "back.out(1.8)", stagger: { amount: time(1.3), from: "random" } });
        say(note, `Every seat sold, and the token moved on to a pool. ${receipt("buyByBudget", "buy the whole curve")}`);
      } else {
        if (!calm) gsap.timeline().to(actor, { scaleX: 0, duration: 0.22, ease: "power2.in" }).add(() => void (actor.src = bustTwo)).to(actor, { scaleX: 1, duration: 0.4, ease: "back.out(2)" });
        else actor.src = bustTwo;
        if (!calm) gsap.to(heads, { yPercent: -22, duration: 0.16, yoyo: true, repeat: 3, stagger: { amount: 0.4, from: "random" } });
        say(note, `A new row on the forehead: the next mask is tier 2. The used record can never be shown again. ${receipt("settle", "settle")}`);
      }
    });
  });

  gsap.set(heads, { yPercent: 110 });
  if (calm) gsap.set(".curtain", { scaleX: 0.88 });
  else {
    // The cloth sways in as the house comes into view.
    ScrollTrigger.create({ trigger: "#show", start: "top 70%", once: true, onEnter: () => curtain(0.12, 1.4) });
    gsap.from(".valance", { yPercent: -60, ease: "none", scrollTrigger: { trigger: "#show", start: "top 95%", end: "top 30%", scrub: 0.4 } });
  }
  say(note, "The token exists, and nobody can buy it yet. Start with any call and see what the contracts answer.");
  mark();
}
