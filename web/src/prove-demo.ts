/** Eight example records and a real proof that one of them is yours. No wallet, and nothing is sent. */
import { animate, stagger } from "motion";
import { calm } from "./env.ts";
import bone from "./img/bone.webp";
import red from "./img/red.webp";
import type { RecordProof } from "./lib/prove.ts";
import { innerOf, leafOf, newSecret } from "./lib/record.ts";
import { $, number, say, short } from "./ui.ts";

const CROWD = 8;
const EXAMPLE_TOKEN = "0x0000000000000000000000000000000000000001";

function shuffled(count: number) {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

export function startProof() {
  const group = $("#eight");
  const text = $("#prove-text");
  const button = $<HTMLButtonElement>("#prove-go");
  const gets = $("#gets");
  const secrets = Array.from({ length: CROWD }, newSecret);
  const leaves = secrets.map((secret) => leafOf(innerOf(secret), 1n));
  const marks = leaves.map((leaf) => leaf.toString(16).padStart(64, "0").slice(0, 4));
  let mine = 2;
  /** Which record stands at each place, once the masks have changed places. */
  let order: number[] = [];
  let side: "yours" | "proving" | "buyers" = "yours";

  group.innerHTML = marks
    .map(
      () =>
        `<button type="button"><span class="face"><img src="${bone}" alt="" width="400" height="547"><img class="coat" src="${red}" alt="" width="400" height="547"></span><code></code></button>`,
    )
    .join("");
  const masks = [...group.children] as HTMLButtonElement[];
  const plate = (place: number, words: string) => void ($("code", masks[place]!).innerHTML = words);

  const label = () => {
    masks.forEach((mask, place) => {
      mask.ariaDisabled = String(side === "proving");
      if (side === "buyers") {
        mask.removeAttribute("aria-pressed");
        mask.setAttribute("aria-label", `Mask ${place + 1} of ${CROWD}`);
        return plate(place, "");
      }
      mask.setAttribute("aria-pressed", String(place === mine));
      mask.setAttribute("aria-label", `Record ${marks[place]}`);
      plate(place, place === mine ? `${marks[place]}<i>, yours</i>` : marks[place]!);
    });
    button.ariaDisabled = String(side === "proving");
  };
  const table = (proof?: RecordProof) => {
    const rows: [string, string][] = proof
      ? [
          ["Track record", '<span class="proof">Tier 1, proven</span>'],
          ["Tree root", `<code>${short(proof.root)}</code>`],
          ["One-time marker", `<code>${short(proof.nullifier)}</code>`],
          ["Which record", "Not in the proof"],
        ]
      : ["Track record", "Tree root", "One-time marker", "Which record"].map((name) => [name, "Nothing yet"]);
    if (!gets.childElementCount) gets.innerHTML = rows.map(([name]) => `<div><dt>${name}</dt><dd></dd></div>`).join("");
    gets.querySelectorAll<HTMLElement>("dd").forEach((cell, i) => say(cell, rows[i]![1]));
  };
  /** All eight turn at once and come back alike. */
  const turn = async (front: boolean) => {
    const faces = masks.map((mask) => $(".face", mask));
    if (!calm) await animate(faces, { rotateY: [0, 90] }, { delay: stagger(0.04), duration: 0.28, ease: "easeIn" });
    group.classList.toggle("front", front);
    label();
    if (!calm) await animate(faces, { rotateY: [-90, 0] }, { delay: stagger(0.04), duration: 0.4, ease: "easeOut" });
  };
  const start = () => {
    say(text, `Record <code>${marks[mine]}</code> is yours. So far only this browser knows`);
    button.textContent = "Prove it";
    table();
  };

  const prove = async () => {
    side = "proving";
    label();
    button.textContent = "Proving in your browser";
    say(text, "Making a zero-knowledge proof on this device. The first one also downloads the prover, so it takes a few seconds");
    try {
      const { proveRecord } = await import("./lib/prove.ts");
      const started = performance.now();
      const proof = await proveRecord({ secret: secrets[mine]!, tier: 1n, leaves, nextSecret: newSecret(), token: EXAMPLE_TOKEN });
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      if (!proof.verified) throw new Error("the proof did not verify");
      order = shuffled(CROWD);
      side = "buyers";
      await turn(true);
      table(proof);
      say(
        text,
        `Made and checked in ${seconds} s, ${number((proof.proof.length - 2) / 2)} bytes. The masks changed places. Can you find yours? Press one to check`,
      );
      button.textContent = "Start again";
    } catch (error) {
      side = "yours";
      button.textContent = "Try the proof again";
      text.textContent = `The proof could not be made: ${error instanceof Error ? error.message : String(error)}. Check the connection, or use a desktop browser`;
    }
    label();
  };

  masks.forEach((mask, place) =>
    mask.addEventListener("click", () => {
      if (side === "yours") {
        mine = place;
        label();
        start();
      } else if (side === "buyers") {
        const record = order[place]!;
        plate(place, marks[record]!);
        mask.setAttribute("aria-label", `Mask ${place + 1}, record ${marks[record]}`);
        say(
          text,
          record === mine
            ? `That is <code>${marks[record]}</code>, yours. You had to open it to know, and a buyer cannot do that`
            : `That is <code>${marks[record]}</code>. Yours was <code>${marks[mine]}</code>, and nothing on the masks told you`,
        );
      }
    }),
  );
  button.addEventListener("click", () => {
    if (side === "yours") void prove();
    else if (side === "buyers") {
      side = "yours";
      start();
      void turn(false);
    }
  });
  button.hidden = false;
  label();
  start();
}
