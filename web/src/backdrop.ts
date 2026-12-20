/**
 * The backdrop is the mechanism: a wall of carved masks, one per record, that keeps trading
 * places. A few are split like the logo. Light moves across the carving; nothing glows.
 */
import { EYES, FACE } from "./masks.ts";

interface Cell {
  col: number;
  row: number;
  kind: number;
}

interface Swap {
  a: Cell;
  b: Cell;
  start: number;
}

const FILLS = [["#2b4a43"], ["#34574f"], ["#e4572e", "#d9a62e"]] as const;
const SPLIT = 2;
const SWAP_MS = 1100;
const FRAME_MS = 1000 / 30;

/** One mask drawn once: shadow below, face, lit upper edge, hollow eyes. */
function sprite(size: number, fills: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(size);
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const face = new Path2D(FACE);
  const scale = size / 272;
  const paint = (dy: number, style: string | CanvasGradient) => {
    context.setTransform(scale, 0, 0, scale, 0, dy * scale);
    context.fillStyle = style;
    context.fill(face);
  };
  paint(16, "#08110f");
  const [left = "#2b4a43", right = left] = fills;
  const across = context.createLinearGradient(0, 0, 256, 0);
  across.addColorStop(0.5, left);
  across.addColorStop(0.5, right);
  paint(0, across);
  const down = context.createLinearGradient(0, 16, 0, 240);
  down.addColorStop(0, "rgb(238 240 230 / 0.16)");
  down.addColorStop(0.45, "rgb(238 240 230 / 0)");
  down.addColorStop(1, "rgb(0 0 0 / 0.38)");
  paint(0, down);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = "#0b1714";
  context.fill(new Path2D(EYES));
  return canvas;
}

/** Fills `host` with the mask wall. The host needs `position: relative` and `isolation: isolate`. */
export function startBackdrop(host: HTMLElement, strength = 1): void {
  const canvas = document.createElement("canvas");
  canvas.className = "backdrop";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return;
  host.prepend(canvas);

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let width = 0;
  let height = 0;
  let step = 0;
  let cells: Cell[] = [];
  let sprites: HTMLCanvasElement[] = [];
  let swaps: Swap[] = [];
  let nextSwap = 0;
  let last = 0;
  let frame = 0;
  let onScreen = false;

  const build = (): void => {
    const ratio = Math.min(window.devicePixelRatio, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    step = width < 700 ? 56 : 84;
    sprites = FILLS.map((fills) => sprite(step * 0.96 * ratio, fills));
    cells = [];
    for (let row = 0; row * step * 0.92 < height; row++) {
      for (let col = 0; col * step < width + step; col++) {
        const seed = (col * 7 + row * 5) % 23;
        cells.push({ col, row, kind: seed === 4 ? SPLIT : seed % 2 });
      }
    }
    swaps = [];
  };

  const place = (cell: Cell): [number, number] => [
    cell.col * step - (cell.row % 2) * (step / 2),
    cell.row * step * 0.92,
  ];

  /** Quiet down the middle, where the text is; fuller toward the edges. */
  const visibility = (x: number, y: number): number => {
    if (width < 700) return 0.3;
    const side = Math.min(1, Math.max(0, (Math.abs(x + step / 2 - width / 2) / width - 0.12) / 0.34));
    const edge = y > height - 120 ? (y - height + 120) / 260 : 0;
    return Math.min(1, 0.16 + 0.76 * side + edge);
  };

  const draw = (time: number): void => {
    context.clearRect(0, 0, width, height);
    swaps = swaps.filter((swap) => {
      if (time - swap.start < SWAP_MS) return true;
      [swap.a.kind, swap.b.kind] = [swap.b.kind, swap.a.kind];
      return false;
    });
    const moving = new Map<Cell, [number, number]>();
    for (const { a, b, start } of swaps) {
      const t = (time - start) / SWAP_MS;
      const eased = t * t * (3 - 2 * t);
      const [ax, ay] = place(a);
      const [bx, by] = place(b);
      moving.set(a, [ax + (bx - ax) * eased, ay + (by - ay) * eased]);
      moving.set(b, [bx + (ax - bx) * eased, by + (ay - by) * eased]);
    }
    for (const cell of cells) {
      const [x, y] = moving.get(cell) ?? place(cell);
      const wave = still ? 0 : Math.sin(x * 0.006 + y * 0.004 - time * 0.00045);
      const accent = cell.kind === SPLIT ? 0.9 : 1;
      context.globalAlpha = visibility(x, y) * accent * strength * (0.82 + 0.18 * wave);
      const art = sprites[cell.kind];
      if (art) context.drawImage(art, x, y, step * 0.96, step * 0.96);
    }
    context.globalAlpha = 1;
  };

  const trade = (time: number): void => {
    const a = cells[Math.floor(Math.random() * cells.length)];
    const b = cells.find((c) => a && c.row === a.row && c.col === a.col + 1);
    if (a && b && !swaps.some((s) => [s.a, s.b].some((c) => c === a || c === b))) swaps.push({ a, b, start: time });
  };

  const tick = (time: number): void => {
    frame = requestAnimationFrame(tick);
    if (time - last < FRAME_MS) return;
    last = time;
    if (time > nextSwap) {
      trade(time);
      nextSwap = time + (document.documentElement.dataset.proving ? 90 : 700);
    }
    draw(time);
  };

  const run = (): void => {
    cancelAnimationFrame(frame);
    if (!still && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
  };

  new ResizeObserver(() => {
    build();
    draw(performance.now());
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    run();
  }).observe(canvas);
  document.addEventListener("visibilitychange", run);
}
