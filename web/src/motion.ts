/**
 * Motion, one owner per job: Lenis scrolls the page, GSAP moves the masks, Motion brings in
 * new content. Nothing moves when the visitor asks for reduced motion.
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { animate } from "motion";

gsap.registerPlugin(ScrollTrigger);

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

export function startMotion(): void {
  if (reduced.matches) return;
  const lenis = new Lenis({ anchors: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((seconds) => lenis.raf(seconds * 1000));
  gsap.ticker.lagSmoothing(0);
  // The page grows when results appear, which moves every trigger below them.
  new ResizeObserver(() => ScrollTrigger.refresh()).observe(document.body);
}

export function enter(element: Element): void {
  if (reduced.matches) return;
  animate(element, { opacity: [0, 1], y: [8, 0] }, { duration: 0.24, ease: [0.2, 0.7, 0.2, 1] });
}

/** The crowd trades places, so no mask can be followed from before to after. */
export function shuffle(container: Element): Promise<void> {
  const masks = [...container.children];
  if (reduced.matches || masks.length < 2) return Promise.resolve();
  const before = masks.map((mask) => mask.getBoundingClientRect());
  const order = before.map((_, i) => (i * 3 + 5) % before.length);
  return new Promise((done) => {
    const timeline = gsap.timeline({ onComplete: () => void (gsap.set(masks, { clearProps: "transform" }), done()) });
    masks.forEach((mask, i) => {
      const to = before[order[i] ?? i] ?? before[i];
      const from = before[i];
      if (!to || !from) return;
      timeline.to(mask, { x: to.left - from.left, y: to.top - from.top, duration: 0.7, ease: "power3.inOut" }, i * 0.03);
    });
  });
}

/** "How it works": the drawing follows whichever step is in the middle of the screen. */
export function followSteps(steps: readonly HTMLElement[], show: (stage: number) => void): void {
  steps.forEach((step, stage) => {
    ScrollTrigger.create({
      trigger: step,
      start: "top 60%",
      end: "bottom 60%",
      onToggle: (self) => {
        if (self.isActive) show(stage);
      },
    });
  });
}

/** A line that fills as the reader moves through `section`. Without motion it is simply full. */
export function followProgress(section: Element, rail: Element): void {
  if (reduced.matches) return;
  gsap.fromTo(
    rail,
    { scaleY: 0 },
    { scaleY: 1, ease: "none", scrollTrigger: { trigger: section, start: "top 60%", end: "bottom 60%", scrub: true } },
  );
}

/** The mask arrives whole, then one half is carried a step lower: the same face, a new wallet. */
export function assemble(mask: Element): void {
  const half = mask.querySelector("path:last-of-type");
  if (reduced.matches || !half) return;
  animate(half, { y: [-20, 0] }, { duration: 0.9, delay: 0.4, ease: [0.6, 0, 0.2, 1] });
}
