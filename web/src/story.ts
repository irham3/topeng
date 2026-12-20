import { newSecret, innerOf, leafOf, nullifierOf } from "./lib/record.ts";
import { followSteps, followProgress } from "./motion.ts";

const short = (value: bigint) => {
  const hex = value.toString(16).padStart(64, "0");
  return `0x${hex.slice(0, 8)}…${hex.slice(-6)}`;
};

/** "How it works" with real hashes of a throwaway key, computed here as the page loads. */
export function startStory(stage: HTMLElement): void {
  const inner = innerOf(newSecret());
  const secret = newSecret();
  const values = [
    ["Stored on chain for an example key:", short(inner)],
    ["Its tier 1 record in the tree:", short(leafOf(inner, 1n))],
    ["One-time marker of another example key:", short(nullifierOf(secret))],
  ] as const;
  const label = stage.querySelector("#stage-label");
  const code = stage.querySelector("#stage-code");

  const show = (step: number): void => {
    stage.dataset.stage = String(step);
    const [text, value] = values[step] ?? values[0];
    if (label) label.textContent = text;
    if (code) code.textContent = value;
  };

  show(0);
  const list = document.querySelector<HTMLElement>(".how-steps");
  if (!list) return;
  followSteps([...list.querySelectorAll<HTMLElement>("li:not(.rail)")], show);
  const rail = list.querySelector(".rail");
  if (rail) followProgress(list, rail);
}
