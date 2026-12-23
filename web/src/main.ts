import "@fontsource/young-serif/latin-400.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "@fontsource/commit-mono/latin-700.css";
import "lenis/dist/lenis.css";
import "@shoelace-style/shoelace/dist/themes/light.css";
import "@shoelace-style/shoelace/dist/components/range/range.js";
import "./style.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { startCrowd, tieThreads } from "./crowdsize.ts";
import { loadDeployment } from "./deployment.ts";
import { calm, near, webgl } from "./env.ts";
import type { Hero, Worn } from "./hero.ts";
import benchBare from "./img/bench-bare.webp";
import benchOne from "./img/bench-one.webp";
import maskOne from "./img/mask-one.webp";
import maskTwo from "./img/mask-two.webp";
import { startShow } from "./show.ts";
import { $, press, say } from "./ui.ts";

gsap.registerPlugin(ScrollTrigger);

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const WEAR: Record<Worn, { image?: string; name: string; proof: string; says: string }> = {
  bare: { name: "Old wallet", proof: "no proof", says: "all four launches, every sale and who funded you" },
  one: { image: maskOne, name: "New wallet", proof: "1 launch proven", says: "one sold-out launch, proven. Your old wallet stays hidden" },
  two: { image: maskTwo, name: "New wallet", proof: "2 launches proven", says: "only 1 creator holds this proof, so it would name you" },
};

/** The still picture answers at once. The 3D bench takes its place when it has loaded. */
function startHero() {
  const picture = $<HTMLImageElement>("#hero-still");
  const choices = $(".choices");
  const readout = $("#hero-readout");
  let hero: Hero | undefined;
  let worn: Worn = "bare";
  let touched = false;
  choices.innerHTML = (Object.keys(WEAR) as Worn[])
    .map((k) => {
      const { image, name, proof } = WEAR[k];
      const icon = image ? `<img src="${image}" alt="" width="520" height="680">` : `<i class="peg"></i>`;
      return `<button type="button" data-wear="${k}">${icon}<span>${name}<small>${proof}</small></span></button>`;
    })
    .join("");
  $("#pick-label").hidden = false;
  const buttons = choices.querySelectorAll<HTMLElement>("button");

  const wear = (k: Worn) => {
    worn = k;
    hero?.wear(k);
    picture.src = k === "one" ? benchOne : benchBare;
    const on = k === "two" ? "bare" : k;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.wear === on)));
    say(readout, `<b>${k === "two" ? "Refused:" : "Buyers see"}</b> ${WEAR[k].says}`);
  };
  const pick = (k: Worn) => {
    touched = true;
    wear(k);
  };
  buttons.forEach((b) => {
    press(b);
    b.addEventListener("click", () => pick(b.dataset.wear as Worn));
  });
  wear("bare");
  // The page opens on the old wallet, then shows what the product changes.
  const demonstrate = () => setTimeout(() => !touched && wear("one"), calm ? 0 : 1800);

  if (!webgl()) return void demonstrate();
  Promise.all([
    import("./hero.ts"),
    ...["74px 'Young Serif'", "600 58px 'Atkinson Hyperlegible Next Variable'", "700 190px 'Commit Mono'"].map((font) => document.fonts.load(font)),
  ])
    .then(([module]) => {
      const canvas = $<HTMLCanvasElement>("#hero-canvas");
      canvas.hidden = false;
      hero = module.startHero(canvas);
      hero.onPick = pick;
      hero.wear(worn);
      picture.hidden = true;
    })
    .catch((error: unknown) => console.warn(`The bench stays a picture: ${message(error)}`))
    .finally(demonstrate);
}

async function openApp() {
  const { startApp } = await import("./app.ts");
  try {
    const deployment = await loadDeployment();
    if (!deployment) {
      const { recorded } = await import("./recorded.ts");
      return await startApp(recorded, message);
    }
    const { live, reason } = await import("./live.ts");
    await startApp(live(deployment), reason).catch((error: unknown) => {
      throw new Error(reason(error));
    });
  } catch (error) {
    $("#source").textContent = `The chain could not be read: ${message(error)} Reload the page to try again.`;
    $("#source").dataset.warn = "true";
    $("#desk").hidden = true;
  } finally {
    ScrollTrigger.refresh();
  }
}

function followGround() {
  const top = $("#top");
  document.querySelectorAll<HTMLElement>("[data-ground]").forEach((section) =>
    ScrollTrigger.create({
      trigger: section,
      // Over the open wall the header needs no ground. Once anything slides under it, it does.
      start: section.id === "hero" ? "top -12px" : "top 30px",
      end: "bottom 30px",
      onLeaveBack: () => section.id === "hero" && (top.dataset.on = "hero"),
      onToggle: (self) => self.isActive && (top.dataset.on = section.dataset.ground),
    }),
  );
}

function startMotion() {
  const lenis = new Lenis({ autoRaf: false, anchors: { offset: 0 }, lerp: 0.12 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  // Things arrive the way they would in the workshop: hung up, set down, slid in.
  gsap.from(".crowd", { rotate: -5, yPercent: 14, ease: "none", scrollTrigger: { trigger: ".limits", start: "top 90%", end: "top 25%", scrub: 0.5 } });
  gsap.from(".leaks li", { rotate: (i) => (i ? 7 : -7), transformOrigin: "50% 0", stagger: 0.14, duration: 1.4, ease: "elastic.out(1,0.4)", scrollTrigger: { trigger: ".leaks", start: "top 60%" } });
  gsap.fromTo(".threads", { "--drawn": 1 }, { "--drawn": 0, ease: "none", scrollTrigger: { trigger: ".leaks", start: "top 80%", end: "top 15%", scrub: 0.4 } });
  gsap.from(".order", { rotate: -6, x: -120, duration: 1, ease: "power3.out", scrollTrigger: { trigger: ".app-in", start: "top 75%" } });
  gsap.from(".sitter", { y: 130, duration: 0.9, ease: "back.out(1.3)", scrollTrigger: { trigger: ".app-in", start: "top 70%" } });
}

startHero();
startShow();
startCrowd();
followGround();
if (!calm) startMotion();
tieThreads();
near($("#rack"), () => {
  import("./rack.ts")
    .then(({ startRack }) => startRack())
    .catch((error: unknown) => ($("#rack-text").textContent = `The rack could not be set up: ${message(error)}. Reload the page to try again.`));
});
near($("#app"), () => void openApp());
document.documentElement.dataset.ready = "";
