import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "lenis/dist/lenis.css";
import "./style.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { inView } from "motion";
import { loadDeployment } from "./deployment.ts";
import { calm } from "./env.ts";
import { startFollow } from "./follow.ts";
import { startHero } from "./hero.ts";
import { movedTo } from "./old-links.ts";
import { watchForTrouble } from "./recover.ts";
import { startHiding } from "./rules.ts";
import { $, arrive, choose, say } from "./ui.ts";

gsap.registerPlugin(ScrollTrigger);

/** Lenis' own anchors run alongside the browser's jump and land beside the target, so links are handled here. */
function followLinks(lenis: Lenis) {
  document.addEventListener("click", (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = $(link.hash);
    const place = () => target.getBoundingClientRect().top + scrollY - $(".nav").offsetHeight;
    event.preventDefault();
    history.pushState(null, "", link.hash);
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    // Sections that fill in on the way down can move the target a little.
    lenis.scrollTo(place(), { duration: 1.1, onComplete: () => lenis.scrollTo(place(), { immediate: true }) });
  });
}

function startScroll() {
  const lenis = new Lenis({ autoRaf: false });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  followLinks(lenis);
  return lenis;
}

/** OpenFour's three steps, with or without the three that Topeng adds. */
function startRail() {
  const rail = $("#rail");
  const note = $("#rail-note");
  const buttons = [...document.querySelectorAll<HTMLElement>("[data-rail]")];
  const notes = ["Buyers can only judge the wallet", "The dark steps are Topeng's"];
  note.textContent = notes[1]!;
  buttons.forEach((button, on) =>
    button.addEventListener("click", () => {
      rail.dataset.on = String(on);
      choose(buttons, button);
      rail.querySelectorAll<HTMLElement>(".tp").forEach((block) => (block.ariaHidden = String(!on)));
      say(note, notes[on]!);
    }),
  );
  if (!calm) inView(rail, () => arrive(rail.querySelectorAll("li div"), { y: 40 }, 0.07), { amount: 0.3 });
}

async function noteLaunches() {
  if (await loadDeployment().catch((error: unknown) => void console.warn("The host did not answer", error))) return;
  $("#open-note").textContent = "Launching is not open right now. You can prepare one today";
}

/** Links to the tools that used to be sections here. */
function followOldLinks() {
  const target = movedTo(location.hash);
  if (target) location.replace(target);
}

watchForTrouble();
followOldLinks();
addEventListener("hashchange", followOldLinks);
const lenis = calm ? undefined : startScroll();
startHero();
startRail();
startFollow(lenis);
startHiding();
void noteLaunches();
if (!calm) gsap.from(".bust", { y: 90, ease: "none", scrollTrigger: { trigger: ".enter", start: "top bottom", end: "top top", scrub: true } });
void document.fonts.ready.then(() => ScrollTrigger.refresh());
