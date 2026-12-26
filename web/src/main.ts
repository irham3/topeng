import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource/commit-mono/latin-400.css";
import "lenis/dist/lenis.css";
import "./style.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { inView } from "motion";
import { isLocal, loadDeployment } from "./deployment.ts";
import { calm, near } from "./env.ts";
import { startFollow } from "./follow.ts";
import { startHero } from "./hero.ts";
import { startCheats, startHiding } from "./rules.ts";
import { addressUrl, run } from "./testnet-run.ts";
import { $, arrive, choose, say, short } from "./ui.ts";

gsap.registerPlugin(ScrollTrigger);

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
  const notes = ["Buyers have only the wallet to judge", "The dark steps are Topeng's, enforced by contracts"];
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

function listContracts() {
  const parts = [
    ["Records and proofs", run.contracts.records],
    ["Trade module", run.contracts.tradeModule],
    ["Token", run.contracts.tokenImplementation],
    ["Proof verifier", run.contracts.verifier],
  ] as const;
  $("#contracts").innerHTML = parts
    .map(([name, address]) => `<li><span>${name}</span><a href="${addressUrl(address)}" target="_blank" rel="noopener">${short(address)}</a></li>`)
    .join("");
}

/** The parts that talk to a chain. They bring viem with them, so they load late. */
async function openApp() {
  const { startApp } = await import("./app.ts");
  try {
    const deployment = await loadDeployment();
    const { recorded } = await import("./recorded.ts");
    if (!deployment) return await startApp([{ ...recorded, mode: `${recorded.mode}. Launching from your own wallet is not open yet` }], message);
    const { live, reason } = await import("./live.ts");
    const mine = live(deployment);
    const backends = isLocal(deployment) ? [mine] : window.ethereum ? [mine, recorded] : [recorded, mine];
    await startApp(backends, reason).catch((error: unknown) => {
      throw new Error(reason(error));
    });
  } catch (error) {
    $("#source").textContent = `The chain could not be read: ${message(error)}. Reload the page to try again`;
  } finally {
    ScrollTrigger.refresh();
  }
}

const lenis = calm ? undefined : startScroll();
startHero();
startRail();
startFollow(lenis);
startCheats();
startHiding();
listContracts();
if (!calm) gsap.from(".bust", { y: 90, ease: "none", scrollTrigger: { trigger: ".launch", start: "top bottom", end: "top top", scrub: true } });
near([$("#prove")], () => {
  import("./prove-demo.ts")
    .then(({ startProof }) => startProof())
    .catch((error: unknown) => ($("#prove-text").textContent = `The proof could not be set up: ${message(error)}. Reload the page to try again`));
});
near(document.querySelectorAll("#check, #check ~ section"), () => void openApp());
void document.fonts.ready.then(() => ScrollTrigger.refresh());
