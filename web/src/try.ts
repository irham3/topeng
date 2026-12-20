/**
 * "Try it": a real proof with no wallet. Eight example records, the visitor owns one, and the
 * browser proves it without showing which. Nothing is sent to a chain.
 */
import { renderMasks } from "./masks.ts";
import { enter, shuffle } from "./motion.ts";
import { innerOf, leafOf, newSecret } from "./lib/record.ts";

const CROWD = 8;
const EXAMPLE_TOKEN = "0x0000000000000000000000000000000000000001";

const short = (value: bigint | string): string => {
  const text = typeof value === "string" ? value : `0x${value.toString(16)}`;
  return `${text.slice(0, 10)}…${text.slice(-6)}`;
};

export function startTry(root: HTMLElement): void {
  const crowd = root.querySelector<HTMLElement>("#try-crowd");
  const button = root.querySelector<HTMLButtonElement>("#try-prove");
  const status = root.querySelector<HTMLElement>("#try-status");
  const result = root.querySelector<HTMLElement>("#try-result");
  const seenRoot = root.querySelector<HTMLElement>("#seen-root");
  const seenNullifier = root.querySelector<HTMLElement>("#seen-nullifier");
  const seenProof = root.querySelector<HTMLElement>("#seen-proof");
  if (!crowd || !button || !status || !result || !seenRoot || !seenNullifier || !seenProof) return;

  const secrets = Array.from({ length: CROWD }, newSecret);
  let mine = 0;

  renderMasks(crowd, CROWD);
  const masks = [...crowd.children].map((svg, i) => {
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "pick";
    pick.setAttribute("aria-label", `Example record ${i + 1}`);
    pick.append(svg);
    crowd.append(pick);
    pick.addEventListener("click", () => {
      if (button.ariaDisabled !== "true") select(i);
    });
    return pick;
  });

  const select = (index: number): void => {
    mine = index;
    masks.forEach((mask, i) => mask.setAttribute("aria-pressed", String(i === index)));
    status.textContent = `Record ${index + 1} is yours. Only your browser knows that.`;
    result.hidden = true;
  };

  const prove = async (): Promise<void> => {
    if (button.ariaDisabled === "true") return;
    button.ariaDisabled = "true";
    document.documentElement.dataset.proving = "true";
    result.hidden = true;
    masks.forEach((mask) => (mask.ariaDisabled = "true"));
    status.textContent = "Proving. The first run downloads the prover, so give it a few seconds…";
    try {
      const { proveRecord } = await import("./lib/prove.ts");
      const started = performance.now();
      const proof = await proveRecord({
        secret: secrets[mine],
        tier: 1n,
        leaves: secrets.map((secret) => leafOf(innerOf(secret), 1n)),
        nextSecret: newSecret(),
        token: EXAMPLE_TOKEN,
      });
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      if (!proof.verified) throw new Error("The proof did not verify.");
      await shuffle(crowd);
      status.textContent = `Proof made and verified in your browser in ${seconds} s.`;
      seenRoot.textContent = short(proof.root);
      seenNullifier.textContent = short(proof.nullifier);
      seenProof.textContent = `${(proof.proof.length - 2) / 2} bytes`;
      result.hidden = false;
      enter(result);
    } catch (error) {
      status.textContent = `Proving failed. Try again, or use a desktop browser. (${error instanceof Error ? error.message : String(error)})`;
    } finally {
      button.ariaDisabled = "false";
      delete document.documentElement.dataset.proving;
      masks.forEach((mask) => (mask.ariaDisabled = "false"));
    }
  };

  button.addEventListener("click", () => void prove());
  select(mine);
}
