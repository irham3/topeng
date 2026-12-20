/** Page scroll and the two entrances. Nothing moves when the visitor asks for reduced motion. */
import { gsap } from "gsap";
import Lenis from "lenis";
import { animate } from "motion";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

export function startMotion(): void {
  if (reduced.matches) return;
  const lenis = new Lenis({ anchors: true });
  gsap.ticker.add((seconds) => lenis.raf(seconds * 1000));
  gsap.ticker.lagSmoothing(0);
}

/** The crowd steps out one mask after another. */
export function revealMasks(container: Element): void {
  if (reduced.matches) return;
  gsap.from(container.children, { opacity: 0, y: 8, duration: 0.3, stagger: 0.04, ease: "power2.out" });
}

export function enter(element: Element): void {
  if (reduced.matches) return;
  animate(element, { opacity: [0, 1], y: [8, 0] }, { duration: 0.24, ease: [0.2, 0.7, 0.2, 1] });
}
