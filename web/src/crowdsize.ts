import { animate } from "motion";
import type { SlRange } from "@shoelace-style/shoelace";
import maskOne from "./img/mask-one.webp";
import { $ } from "./ui.ts";
import { calm } from "./env.ts";

/** Red threads from the masked creator to what still gives them away. */
export function tieThreads() {
  const box = $(".leaks");
  const svg = $<SVGSVGElement>(".threads", box);
  const draw = () => {
    const b = box.getBoundingClientRect();
    const s = $(".leaks img", document).getBoundingClientRect();
    const from = [s.left - b.left + s.width * 0.45, s.top - b.top + s.height * 0.86] as const;
    svg.setAttribute("viewBox", `0 0 ${b.width} ${b.height}`);
    svg.innerHTML = [...box.querySelectorAll("li")]
      .map((li) => {
        const r = li.getBoundingClientRect();
        const left = r.left + r.width / 2 < b.left + b.width / 2;
        const x = (left ? r.right : r.left) - b.left + (left ? -20 : 20);
        const y = r.top - b.top + 26;
        const sag = Math.max(from[1], y) + 34;
        return `<path pathLength="1" d="M${from[0]} ${from[1]}C${from[0] + (x - from[0]) * 0.35} ${sag} ${x + (left ? 90 : -90)} ${y + 60} ${x} ${y}"/>`;
      })
      .join("");
  };
  draw();
  new ResizeObserver(draw).observe(box);
}

export function startCrowd() {
  const crowd = $("#crowd");
  const range = $<SlRange>("#crowd-size");
  const odds = $("#odds");
  const text = $("#odds-text");
  crowd.innerHTML = Array.from({ length: 24 }, () => `<img src="${maskOne}" alt="" width="520" height="680">`).join("");
  const all = [...crowd.children] as HTMLElement[];
  let shown = 0;

  const draw = (size: number) => {
    const across = size <= 3 ? size : size <= 8 ? 4 : size <= 15 ? 5 : 6;
    crowd.style.setProperty("--across", String(Math.max(across, 2)));
    all.forEach((m, i) => {
      const on = i < size;
      if (on && i >= shown && !calm) void animate(m, { scale: [0.4, 1], rotate: [i % 2 ? 24 : -24, 0] }, { type: "spring", stiffness: 300, damping: 18 });
      m.hidden = !on;
    });
    shown = size;
    const enough = size >= 3;
    crowd.dataset.enough = String(enough);
    odds.textContent = enough ? `1 in ${size}` : "Refused";
    text.textContent = enough
      ? "is the best guess a buyer has about which record you used"
      : `because ${size === 1 ? "1 record is" : "2 records are"} too few to hide in. The registry asks for 3`;
  };
  range.tooltipFormatter = (value) => `${value} records`;
  range.addEventListener("sl-input", () => draw(range.value));
  draw(3);
}
