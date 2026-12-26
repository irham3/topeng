/** The mask on the first screen: taken off, worn bare, or lacquered on the half that carries the proof. */
import { animate, type AnimationPlaybackControls } from "motion";
import { calm } from "./env.ts";
import { $ } from "./ui.ts";

export type Origin = "old" | "new" | "topeng";

/** One scale runs through all three pictures: 0 is off, 1 is worn bare, 2 is lacquered. */
const PLACE: Record<Origin, number> = { old: 0, new: 1, topeng: 2 };
/** Where the lacquer starts and ends, in percent of the picture's height. */
const COAT = { from: 11, to: 70 };
const SECONDS = 0.85;
const FRAMES = Object.values(import.meta.glob<string>("./img/off/*.webp", { eager: true, query: "?url", import: "default" }));

async function loadFrame(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export function startMask() {
  const view = $("#mask");
  const [bare, proof, old] = ["#bare", "#proof", "#off"].map((id) => $(id)) as [HTMLElement, HTMLElement, HTMLElement];
  const canvas = $<HTMLCanvasElement>("#lift");
  const brush = canvas.getContext("2d");
  let frames: HTMLImageElement[] = [];
  let loading: Promise<void> | undefined;
  let place = PLACE.topeng;
  let move: AnimationPlaybackControls | undefined;

  const load = () =>
    (loading ??= Promise.all(FRAMES.map(loadFrame))
      .then((images) => void (frames = images))
      .catch(() => void (loading = undefined)));

  const draw = (next: number) => {
    place = next;
    const coat = Math.max(0, next - 1);
    const lifted = Math.round((1 - Math.min(1, next)) * (FRAMES.length + 1));
    const frame = frames[lifted - 1];
    const isOff = next < 1 && (lifted > FRAMES.length || (!frame && next < 0.5));
    canvas.hidden = !frame;
    old.hidden = !isOff;
    proof.hidden = coat === 0;
    bare.hidden = coat === 1 || isOff || !!frame;
    view.classList.toggle("coating", coat > 0 && coat < 1);
    view.style.setProperty("--coat", `${COAT.from + (COAT.to - COAT.from) * coat}%`);
    if (!frame || !brush) return;
    brush.clearRect(0, 0, canvas.width, canvas.height);
    brush.drawImage(frame, 0, 0, canvas.width, canvas.height);
  };

  return {
    load,
    set(origin: Origin, instant = calm) {
      move?.stop();
      const target = PLACE[origin];
      if (instant || target === place) return draw(target);
      if (target < 1) void load();
      move = animate(place, target, { duration: SECONDS * Math.abs(target - place), ease: "easeInOut", onUpdate: draw });
    },
  };
}
