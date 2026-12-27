/** The launch from our own testnet run, shown while the visitor has none to look at. */
import { run, sent } from "./testnet-run.ts";
import { $, number } from "./ui.ts";

const STEPS = [
  ["Created the token", "Arjuna: create"],
  ["Attached the proof", "Arjuna: attach the proof"],
  ["Sold out the curve", "Arjuna: buy the whole curve"],
  ["Settled, its next record is tier 2", "Arjuna: settle"],
] as const;

export function drawExample() {
  $("#example-steps").innerHTML = STEPS.map(([title, step]) => {
    const { gas, url } = sent(step);
    return `<li><span>${title}</span><a href="${url}" target="_blank" rel="noopener">${number(gas)} gas</a></li>`;
  }).join("");
  $<HTMLAnchorElement>("#example-open").href = `/app?token=${run.provenLaunch.token}#check`;
}
