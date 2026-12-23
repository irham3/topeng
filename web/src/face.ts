/** A carved topeng: one height field for the shape, one canvas for the paint. */
import * as THREE from "three";

const g = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) =>
  Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const TOP = 1.26;
export const CHIN = -1.36;

/** Outline radius in direction (cos, sin): a broad brow that narrows to the chin. */
function outline(angle: number): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (s >= 0) return 1 / (Math.abs(c / 1.0) ** 2.25 + Math.abs(s / TOP) ** 2.25) ** (1 / 2.25);
  const n = 1.72;
  return 1 / (Math.abs(c / 1.0) ** n + Math.abs(s / -CHIN) ** n) ** (1 / n);
}

const mouthY = (x: number) => -0.63 + 0.26 * x * x;

export function height(px: number, y: number): number {
  const x = Math.abs(px);
  const r = Math.min(0.999, Math.hypot(px, y) / outline(Math.atan2(y, px)));
  let z = 0.74 * (1 - r ** 2.3) ** 0.62;

  // Nose: a long ridge from the brows, widening to the tip, cut off sharply below.
  const along = step(0.52, -0.2, y);
  const width = 0.062 + 0.085 * along;
  const cut = step(-0.31, -0.215, y);
  z += (0.05 + 0.31 * along ** 1.25) * Math.exp(-((x / width) ** 1.9)) * cut * step(0.62, 0.42, y);
  z += 0.135 * g(x, y, 0.135, -0.19, 0.075, 0.075);
  z += 0.05 * g(x, y, 0, 0.62, 0.05, 0.13);

  // Brow ridge, sockets, heavy lids and the long slit eyes.
  const browY = 0.44 + 0.12 * Math.sin(Math.min(1, x / 0.72) * Math.PI * 0.85);
  z += 0.055 * Math.exp(-(((y - browY) / 0.075) ** 2)) * step(0.1, 0.22, x) * step(0.92, 0.66, x);
  z -= 0.12 * g(x, y, 0.36, 0.22, 0.27, 0.15);
  z += 0.1 * g(x, y, 0.44, 0.2, 0.25, 0.085);
  z += 0.05 * g(x, y, 0.44, 0.02, 0.24, 0.05);

  // Cheeks lifted by the smile, and the fold beside the nose.
  z += 0.12 * g(x, y, 0.5, -0.2, 0.24, 0.2);
  z -= 0.045 * Math.exp(-(((x - (0.27 + 0.3 * (-0.2 - y))) / 0.045) ** 2)) * step(-0.58, -0.45, y) * step(-0.15, -0.26, y);

  // Lips.
  const m = mouthY(x);
  const lip = step(0.47, 0.34, x);
  z += 0.105 * Math.exp(-(((y - m - 0.075) / 0.05) ** 2)) * lip;
  z += 0.13 * Math.exp(-(((y - m + 0.095) / 0.065) ** 2)) * step(0.4, 0.2, x);
  z -= 0.07 * Math.exp(-(((y - m) / 0.03) ** 2)) * lip;
  z += 0.03 * g(x, y, 0, -0.4, 0.09, 0.09);
  z += 0.1 * g(x, y, 0, -1.04, 0.2, 0.13);
  return z;
}

export function shell(detail = 150): THREE.BufferGeometry {
  const n = detail;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const e = 0.006;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1;
      const v = (j / n) * 2 - 1;
      const dx = u * Math.sqrt(1 - (v * v) / 2);
      const dy = v * Math.sqrt(1 - (u * u) / 2);
      const k = outline(Math.atan2(dy, dx)) * 0.995;
      const x = dx * k;
      const y = dy * k;
      pos.push(x, y, height(x, y));
      const fx = (height(x + e, y) - height(x - e, y)) / (2 * e);
      const fy = (height(x, y + e) - height(x, y - e)) / (2 * e);
      const l = Math.hypot(fx, fy, 1);
      nor.push(-fx / l, -fy / l, 1 / l);
      uv.push((x + 1.05) / 2.1, (y + 1.42) / 2.74);
      if (i < n && j < n) {
        const a = j * (n + 1) + i;
        idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  return geometry;
}

/** The band between the painted face and the hollow back. */
export function rim(depth = 0.09): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 180;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = outline(a);
    pos.push(Math.cos(a) * k * 0.995, Math.sin(a) * k * 0.995, height(Math.cos(a) * k * 0.995, Math.sin(a) * k * 0.995));
    pos.push(Math.cos(a) * k * 1.012, Math.sin(a) * k * 1.012, -depth * 0.4);
    pos.push(Math.cos(a) * k * 0.93, Math.sin(a) * k * 0.93, -depth);
    if (i < n) {
      const b = i * 3;
      idx.push(b, b + 1, b + 4, b, b + 4, b + 3, b + 1, b + 2, b + 5, b + 1, b + 5, b + 4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  return geometry;
}

export const RED = "#cf3f22";
export const GOLD = "#dd9a1c";
const INK = "#1c1512";
const IVORY = "#f0e6cc";
const W = 1024;
const H = 1336;
const px = (x: number) => ((x + 1.05) / 2.1) * W;
const py = (y: number) => (1 - (y + 1.42) / 2.74) * H;

type Ctx = CanvasRenderingContext2D;
const sheet = () => {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  return canvas;
};
const curve = (c: Ctx, points: [number, number][]) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(px(x), py(y)) : c.moveTo(px(x), py(y))));
};

/** Upper and lower edge of the eye slit, for one side. */
const eye = (side: number) => {
  const top: [number, number][] = [];
  const low: [number, number][] = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const x = 0.17 + t * 0.56;
    const base = 0.075 + 0.07 * t;
    top.push([side * x, base + 0.085 * Math.sin(Math.PI * t) ** 0.8]);
    low.unshift([side * x, base - 0.025 * Math.sin(Math.PI * t)]);
  }
  return [...top, ...low];
};

function wood(c: Ctx, base: string, dark: string, seed = 1) {
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);
  let s = seed * 9301;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  c.strokeStyle = dark;
  for (let i = 0; i < 130; i++) {
    const x = rnd() * W;
    c.globalAlpha = 0.05 + rnd() * 0.13;
    c.lineWidth = 1 + rnd() * 5;
    c.beginPath();
    for (let y = -20; y < H + 20; y += 40) c.lineTo(x + Math.sin(y / 260 + x / 90) * 26 + Math.sin(y / 70 + i) * 3, y);
    c.stroke();
  }
  c.globalAlpha = 1;
}

export type Look = "raw" | "one" | "two" | "three" | "person";

/** Same tier, same paint: nothing on the front says which record it is. */
export function paint(look: Look): { map: THREE.CanvasTexture; alpha: THREE.CanvasTexture } {
  const canvas = sheet();
  const c = canvas.getContext("2d")!;
  const painted = look !== "raw" && look !== "person";
  if (!painted) wood(c, look === "raw" ? "#d8ab73" : "#a9713f", "#5d3517", look === "raw" ? 3 : 8);
  else {
    c.fillStyle = RED;
    c.fillRect(0, 0, W / 2, H);
    c.fillStyle = GOLD;
    c.fillRect(W / 2, 0, W / 2, H);
    // Hand lacquer: faint brush marks along the face.
    let s = 77;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) {
      c.globalAlpha = 0.035;
      c.strokeStyle = rnd() > 0.5 ? "#fff2d0" : "#5a1408";
      c.lineWidth = 2 + rnd() * 8;
      const x = rnd() * W;
      const y = rnd() * H;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 14, y + 60, x + 6, y + 130 + rnd() * 90);
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  c.lineJoin = c.lineCap = "round";
  for (const side of [-1, 1]) {
    // Eye rim.
    curve(c, eye(side));
    c.closePath();
    c.lineWidth = look === "raw" ? 5 : 30;
    c.strokeStyle = look === "raw" ? "#7a4a24" : INK;
    c.stroke();
    if (painted) {
      c.lineWidth = 9;
      c.strokeStyle = IVORY;
      curve(c, eye(side).slice(0, 31).map(([x, y]) => [x, y + 0.05]));
      c.stroke();
    }
    // Brow with the curl of a Panji mask at its inner end.
    const brow: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      brow.push([side * (0.2 + 0.62 * t), 0.42 + 0.17 * Math.sin(t * Math.PI * 0.82)]);
    }
    c.strokeStyle = look === "raw" ? "#8a5a30" : INK;
    for (let i = 0; i < brow.length - 1; i++) {
      c.lineWidth = (look === "raw" ? 0.4 : 1) * (4 + 26 * Math.sin((i / 39) * Math.PI) ** 0.7);
      curve(c, [brow[i]!, brow[i + 1]!]);
      c.stroke();
    }
    if (painted) {
      const curl: [number, number][] = [];
      for (let i = 0; i <= 50; i++) {
        const a = (i / 50) * Math.PI * 3.1;
        const q = 0.068 * (1 - i / 62);
        curl.push([side * (0.2 + Math.sin(a) * q), 0.352 + Math.cos(a) * q]);
      }
      c.lineWidth = 9;
      curve(c, curl);
      c.stroke();
    }
  }
  if (painted || look === "person") {
    // Lips and teeth.
    const lip = (dy: number, half: number, bow = 0): [number, number][] =>
      Array.from({ length: 41 }, (_, i) => {
        const x = -half + (i / 40) * half * 2;
        return [x, mouthY(x) + dy * (1 - (x / half) ** 2) ** 0.7 - bow * Math.exp(-((x / 0.06) ** 2))];
      });
    c.fillStyle = look === "person" ? "#7d3a22" : "#8e1a14";
    curve(c, [...lip(0.13, 0.44, 0.035), ...lip(-0.18, 0.44).reverse()]);
    c.fill();
    c.fillStyle = INK;
    curve(c, [...lip(0.045, 0.37), ...lip(-0.05, 0.37).reverse()]);
    c.fill();
    if (painted) {
      c.fillStyle = IVORY;
      curve(c, [...lip(0.034, 0.3), ...lip(-0.02, 0.3).reverse()]);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 3;
      for (let i = -5; i <= 5; i++) {
        curve(c, [[i * 0.055, mouthY(i * 0.055) + 0.04], [i * 0.055, mouthY(i * 0.055) - 0.03]]);
        c.stroke();
      }
    }
  }
  if (painted) {
    // The seam of the logo.
    c.strokeStyle = INK;
    c.lineWidth = 7;
    curve(c, [[0, 1.3], [0, 0.72]]);
    c.stroke();
    curve(c, [[0, -0.86], [0, -1.4]]);
    c.stroke();
    // One row of forehead work per tier.
    const rows = look === "one" ? 1 : look === "two" ? 2 : 3;
    for (let row = 0; row < rows; row++) {
      const y0 = 0.93 - row * 0.135;
      const count = 15 - row;
      for (let i = 0; i < count; i++) {
        const t = (i / (count - 1)) * 2 - 1;
        const x = t * (0.64 + row * 0.09);
        const y = y0 - 0.2 * t * t;
        c.save();
        c.translate(px(x), py(y));
        c.rotate(t * 0.5);
        c.fillStyle = INK;
        c.beginPath();
        c.ellipse(0, 0, 25, 34, 0, 0, 7);
        c.fill();
        c.fillStyle = IVORY;
        c.beginPath();
        c.ellipse(0, 0, 17, 26, 0, 0, 7);
        c.fill();
        c.fillStyle = row === 1 ? "#1f5a4c" : RED;
        c.beginPath();
        c.ellipse(0, 6, 8, 13, 0, 0, 7);
        c.fill();
        c.restore();
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const holes = sheet();
  const h = holes.getContext("2d")!;
  h.fillStyle = "#fff";
  h.fillRect(0, 0, W, H);
  if (look !== "person") {
    h.fillStyle = "#000";
    for (const side of [-1, 1]) {
      curve(h, eye(side));
      h.fill();
    }
  }
  return { map, alpha: new THREE.CanvasTexture(holes) };
}

let shellGeometry: THREE.BufferGeometry | undefined;
let rimGeometry: THREE.BufferGeometry | undefined;
const looks = new Map<Look, { front: THREE.Material; back: THREE.Material }>();

/** The hollow side, with an optional mark cut into it. */
export function inside(mark = "", mine = false): THREE.MeshStandardMaterial {
  const canvas = sheet();
  const c = canvas.getContext("2d")!;
  wood(c, "#b98650", "#4e2c12", 5);
  if (mark) {
    c.save();
    c.translate(px(0), py(0.62));
    // Seen from behind, so the cut is mirrored on the sheet.
    c.scale(-1, 1);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "700 190px 'Commit Mono', monospace";
    c.fillStyle = "#fbe3b4";
    c.fillText(mark, 3, 6);
    c.fillStyle = mine ? "#a51f0c" : "#3a1d0b";
    c.fillText(mark, 0, 0);
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.BackSide });
}

export function mask(look: Look, back?: THREE.Material): THREE.Group {
  shellGeometry ??= shell();
  rimGeometry ??= rim();
  let skin = looks.get(look);
  if (!skin) {
    const { map, alpha } = paint(look);
    const lacquer = look !== "raw" && look !== "person";
    skin = {
      front: new THREE.MeshPhysicalMaterial({
        map,
        alphaMap: alpha,
        alphaTest: 0.5,
        roughness: lacquer ? 0.42 : 0.78,
        clearcoat: lacquer ? 0.55 : 0,
        clearcoatRoughness: 0.28,
      }),
      back: inside(),
    };
    (skin.back as THREE.MeshStandardMaterial).alphaMap = alpha;
    skin.back.alphaTest = 0.5;
    looks.set(look, skin);
  }
  const group = new THREE.Group();
  const front = new THREE.Mesh(shellGeometry, skin.front);
  const hollow = new THREE.Mesh(shellGeometry, back ?? skin.back);
  const edge = new THREE.Mesh(rimGeometry, new THREE.MeshStandardMaterial({ color: "#7a4a24", roughness: 0.8, side: THREE.DoubleSide }));
  front.castShadow = true;
  front.receiveShadow = true;
  group.add(front, hollow, edge);
  return group;
}
