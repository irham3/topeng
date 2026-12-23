/** Eight records on a rack, and a real proof that one of them is yours. No wallet, nothing is sent. */
import { animate, stagger } from "motion";
import { calm, webgl } from "./env.ts";
import maskOne from "./img/mask-one.webp";
import maskRaw from "./img/mask-raw.webp";
import { innerOf, leafOf, newSecret } from "./lib/record.ts";
import type { RecordProof } from "./lib/prove.ts";
import { $, number, press, say, short } from "./ui.ts";

const CROWD = 8;
const EXAMPLE_TOKEN = "0x0000000000000000000000000000000000000001";

export interface View {
  pick(record: number): void;
  turn(order: number[]): Promise<void>;
  reveal(place: number, record: number): void;
  reset(): void;
}

/** Without WebGL the picks carry pictures instead. */
function still(picks: HTMLElement, marks: readonly string[]): View {
  const buttons = [...picks.children] as HTMLElement[];
  const picture = (src: string, mark = "") => `<img src="${src}" alt="" width="520" height="680">${mark && `<code>${mark}</code>`}`;
  picks.classList.add("pictured");
  const reset = () => buttons.forEach((b, i) => (b.innerHTML = picture(maskRaw, marks[i])));
  reset();
  return {
    pick: () => {},
    turn: async () => buttons.forEach((b) => (b.innerHTML = picture(maskOne))),
    reveal: (place, record) => void (buttons[place]!.innerHTML = picture(maskRaw, marks[record])),
    reset,
  };
}

export async function startRack() {
  const picks = $(".rack-picks");
  const title = $("#rack-title");
  const text = $("#rack-text");
  const button = $<HTMLButtonElement>("#prove");
  const gets = $("#buyer-gets");
  const secrets = Array.from({ length: CROWD }, newSecret);
  const leaves = secrets.map((secret) => leafOf(innerOf(secret), 1n));
  const marks = leaves.map((leaf) => leaf.toString(16).padStart(64, "0").slice(0, 4));
  let mine = 2;
  let order = marks.map((_, i) => i);
  let side: "back" | "turning" | "front" = "back";

  picks.innerHTML = marks.map(() => `<button type="button"></button>`).join("");
  const buttons = [...picks.children] as HTMLButtonElement[];
  const canvas = $<HTMLCanvasElement>("#rack-canvas");
  let view: View;
  if (webgl()) view = (await import("./rack-scene.ts")).drawRack(canvas, picks, marks);
  else {
    canvas.remove();
    view = still(picks, marks);
  }

  const label = () => {
    buttons.forEach((b, place) => {
      b.setAttribute("aria-label", side === "back" ? `Record ${marks[place]}` : `Mask ${place + 1} of ${CROWD}`);
      if (side === "back") b.setAttribute("aria-pressed", String(place === mine));
      else b.removeAttribute("aria-pressed");
      b.ariaDisabled = String(side === "turning");
    });
    button.ariaDisabled = String(side === "turning");
  };
  const table = (proof?: RecordProof) => {
    const rows: [string, string][] = [
      ["Tier", proof ? "1" : "Waiting"],
      ["Tree root", proof ? `<code>${short(proof.root)}</code>` : "Waiting"],
      ["One-time marker", proof ? `<code>${short(proof.nullifier)}</code>` : "Waiting"],
      ["Which record", proof ? "Not in the proof" : "Waiting"],
    ];
    gets.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    gets.dataset.known = String(!!proof);
    if (proof && !calm) void animate(gets.querySelectorAll("div"), { y: [36, 0], rotate: [-3, 0] }, { delay: stagger(0.09), type: "spring", stiffness: 260, damping: 19 });
  };
  const back = () => {
    if (side === "front") view.reset();
    side = "back";
    order = marks.map((_, i) => i);
    view.pick(mine);
    say(title, "Pick the mask that is yours");
    say(text, "You stand behind the rack. Each mask is one launch that sold out, marked inside with the start of its record's hash. Your browser made these eight just now.");
    button.textContent = "Prove it and turn the rack";
    table();
    label();
  };

  const prove = async () => {
    side = "turning";
    label();
    button.textContent = "Proving in your browser";
    say(text, "Making a zero-knowledge proof on this device. The first time also downloads the prover, so give it a few seconds.");
    try {
      const { proveRecord } = await import("./lib/prove.ts");
      const started = performance.now();
      const proof = await proveRecord({ secret: secrets[mine]!, tier: 1n, leaves, nextSecret: newSecret(), token: EXAMPLE_TOKEN });
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      if (!proof.verified) throw new Error("the proof did not verify");
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      await view.turn(order);
      side = "front";
      say(title, "Now find it from the front");
      say(text, `Proof made and checked in ${seconds} s. A buyer gets the four facts below and ${number((proof.proof.length - 2) / 2)} bytes of proof. Turn any mask over to test your guess.`);
      button.textContent = "Go back behind the rack";
      table(proof);
    } catch (error) {
      side = "back";
      button.textContent = "Try the proof again";
      text.textContent = `The proof could not be made: ${error instanceof Error ? error.message : String(error)}. Check the connection, or use a desktop browser.`;
    }
    label();
  };

  buttons.forEach((b, place) =>
    b.addEventListener("click", () => {
      if (side === "back") {
        mine = place;
        view.pick(mine);
        label();
        say(text, `Record <code>${marks[mine]}</code> is yours. So far only your side of the rack knows that.`);
      } else if (side === "front") {
        const record = order[place]!;
        view.reveal(place, record);
        b.setAttribute("aria-label", `Mask ${place + 1}, record ${marks[record]}`);
        say(
          text,
          record === mine
            ? `You found <code>${marks[record]}</code>, and you had to turn it over to know. A buyer cannot do that.`
            : `This one is <code>${marks[record]}</code>. Yours was <code>${marks[mine]}</code>. The fronts gave you no help.`,
        );
      }
    }),
  );
  button.addEventListener("click", () => {
    if (side === "front") back();
    else if (side === "back") void prove();
  });
  press(button);
  button.hidden = false;
  back();
}
