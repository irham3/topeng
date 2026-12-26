/** The workshop: a creator on the bench, facts tied to them, and masks to try on. */
import * as THREE from "three";
import gsap from "gsap";
import { mask, type Look } from "./face.ts";
import { calm } from "./env.ts";
import { brush, chisel, mallet, planks, pot, random, shaving, stage, texture, turned, type Stage } from "./world.ts";

export type Worn = "bare" | "one" | "two";

interface Logo {
  file: string;
  /** Width over height, from the file's own view box. */
  ratio: number;
}
const BNB_CHAIN: Logo = { file: "/brand/partners/bnb-chain-symbol-black.svg", ratio: 1 };
const FOUR_MEME: Logo = { file: "/brand/partners/fourmeme-square.svg", ratio: 24 / 25 };

interface Fact {
  title: string;
  lines: string[];
  /** Where this fact can be read: the chain holds the wallet, Four.meme holds the launches. */
  logo?: Logo;
}
const KNOWN: Fact[] = [
  { title: "Old wallet", lines: ["0x91c…a07", "4 launches"], logo: BNB_CHAIN },
  { title: "Earlier tokens", lines: ["KODOK, SATE", "and 2 more"], logo: FOUR_MEME },
  { title: "Earlier sales", lines: ["Every one,", "with amounts"] },
  { title: "Wallet funding", lines: ["Still visible", "to buyers"] },
];
const NEW_WALLET: Fact = { title: "New wallet", lines: ["0x5e2…b19", "never used"], logo: BNB_CHAIN };
const TIER: Fact = { title: "Track record", lines: ["1 launch sold", "out, proven"], logo: FOUR_MEME };
const COVERED: Fact = { title: "Old wallet", lines: ["Hidden from", "buyers"] };

const INK = "#1d1712";

function tagTexture(fact: Fact, ground: string, ink = INK) {
  return texture(768, 480, (c) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, 768, 480);
    const r = random(fact.title.length * 53 + 3);
    c.strokeStyle = "#7a4c22";
    for (let i = 0; i < 26; i++) {
      c.globalAlpha = 0.05 + r() * 0.05;
      c.lineWidth = 1 + r() * 3;
      const y = r() * 480;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(250, y + 14, 500, y - 14, 768, y + 5);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.fillStyle = ink;
    c.textBaseline = "alphabetic";
    c.font = "600 72px 'Atkinson Hyperlegible Next Variable'";
    c.fillText(fact.title, 56, 188);
    c.font = "400 90px 'Young Serif'";
    fact.lines.forEach((line, i) => {
      c.fillText(line, 54, 302 + i * 104);
    });
  });
}

const tagShape = (() => {
  const w = 0.8;
  const h = 0.5;
  const s = new THREE.Shape();
  s.moveTo(-w, -h);
  s.lineTo(w, -h);
  s.lineTo(w, h - 0.17);
  s.lineTo(w - 0.17, h);
  s.lineTo(-w + 0.17, h);
  s.lineTo(-w, h - 0.17);
  s.closePath();
  s.holes.push(new THREE.Path().absellipse(0, h - 0.13, 0.05, 0.05, 0, Math.PI * 2, true));
  return s;
})();
const tagBody = new THREE.ExtrudeGeometry(tagShape, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
const tagFace = new THREE.ShapeGeometry(tagShape);
{
  const p = tagFace.attributes.position!;
  const uv = tagFace.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.8) / 1.6, (p.getY(i) + 0.5) / 1);
}

const LOGO_HEIGHT = 0.25;
/** A brand's own file on a flat, unlit face, so light and shade leave its colours alone. */
function logoFace({ file, ratio }: Logo) {
  const material = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, visible: false });
  const picture = new Image();
  picture.onload = () => {
    material.map = texture(Math.round(256 * ratio), 256, (c) => c.drawImage(picture, 0, 0, c.canvas.width, c.canvas.height));
    material.visible = true;
    material.needsUpdate = true;
  };
  picture.src = file;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(LOGO_HEIGHT * ratio, LOGO_HEIGHT), material);
  face.position.set(0.56, 0.225, 0.068);
  return face;
}

/** Swings from its nail: the group's origin is the nail. */
function tag(fact: Fact, ground: string, ink?: string) {
  const swing = new THREE.Group();
  const board = new THREE.Group();
  board.position.y = -0.62;
  const body = new THREE.Mesh(tagBody, new THREE.MeshStandardMaterial({ color: ground, roughness: 0.75 }));
  body.castShadow = body.receiveShadow = true;
  const face = new THREE.Mesh(tagFace, new THREE.MeshStandardMaterial({ map: tagTexture(fact, ground, ink), roughness: 0.75 }));
  face.position.z = 0.06;
  face.receiveShadow = true;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), new THREE.MeshStandardMaterial({ color: "#a42a14", roughness: 0.9 }));
  cord.position.set(0, -0.14, 0.02);
  board.add(body, face);
  if (fact.logo) board.add(logoFace(fact.logo));
  swing.add(cord, board);
  return { swing, board, cord, speed: 0, angle: 0 };
}
type Tag = ReturnType<typeof tag>;

const SIGN = 0.34;
/** A small painted board that names an object in the scene. */
function sign(text: string, width: number) {
  const face = texture(1024, Math.round((1024 * SIGN) / width), (c) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = "#f3e6c6";
    c.fillRect(0, 0, w, h);
    c.fillStyle = INK;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `600 ${Math.round(h * 0.62)}px 'Atkinson Hyperlegible Next Variable'`;
    c.fillText(text, w / 2, h * 0.54, w * 0.92);
  });
  const edge = new THREE.MeshStandardMaterial({ color: "#d9c08e", roughness: 0.8 });
  const front = new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, SIGN, 0.05), [edge, edge, edge, edge, front, edge]);
  board.castShadow = true;
  return board;
}

/** The two-tone wall of a Javanese workshop: chalk above, lacquer green below. */
const wallTexture = () =>
  texture(2048, 1024, (c) => {
    c.fillStyle = "#ece4c8";
    c.fillRect(0, 0, 2048, 1024);
    const r = random(12);
    for (let i = 0; i < 420; i++) {
      c.globalAlpha = 0.022;
      c.fillStyle = r() > 0.5 ? "#fffbe8" : "#c2b88f";
      c.beginPath();
      c.ellipse(r() * 2048, r() * 640, 60 + r() * 200, 18 + r() * 60, r() * 3, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
    c.fillStyle = "#1f5a4c";
    c.fillRect(0, 628, 2048, 396);
    for (let x = 0; x < 2048; x += 73) {
      c.fillStyle = "#143f35";
      c.fillRect(x, 648, 3, 376);
      c.fillStyle = "#2d6d5d";
      c.fillRect(x + 3, 648, 2, 376);
    }
    c.fillStyle = "#17493d";
    c.fillRect(0, 622, 2048, 26);
    c.fillStyle = "#357a69";
    c.fillRect(0, 622, 2048, 5);
  });

export interface Hero {
  wear(choice: Worn): void;
  onPick: (choice: Worn) => void;
}

/** The creator alone, for the still pictures used lower on the page. */
export const forStill = { build: null as null | (() => THREE.Group) };

export function startHero(canvas: HTMLCanvasElement): Hero {
  const hero: Hero = { wear, onPick: () => {} };
  const room = new THREE.Group();
  let current: Worn = "bare";

  const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshStandardMaterial({ map: wallTexture(), color: "#fff1d2", roughness: 0.95, envMapIntensity: 0.35 }));
  wall.position.set(0, 2.2, -2.6);
  wall.receiveShadow = true;

  const top = planks("#b87a42", "#5b2f12", "#e3b277", 4);
  top.wrapS = THREE.RepeatWrapping;
  top.repeat.set(1.4, 1);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(22, 0.3, 3.4), new THREE.MeshStandardMaterial({ map: top, roughness: 0.62, envMapIntensity: 0.4 }));
  bench.position.set(0, -0.15, 0);
  bench.receiveShadow = bench.castShadow = true;
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 7),
    new THREE.MeshStandardMaterial({ map: planks("#3a2013", "#1b0d06", "#573321", 3, 9), roughness: 0.85, envMapIntensity: 0.25 }),
  );
  apron.position.set(0, -3.8, 1.5);
  apron.receiveShadow = true;

  // The creator: a carved head on a turned stand, in a batik headcloth.
  const creator = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: "#a06a3a", roughness: 0.7, envMapIntensity: 0.5 });
  const face = mask("person");
  face.scale.setScalar(0.94);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), skin);
  skull.scale.set(0.93, 1.16, 0.92);
  skull.position.set(0, 0.06, -0.24);
  const cloth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.47),
    new THREE.MeshStandardMaterial({
      roughness: 0.85,
      envMapIntensity: 0.4,
      side: THREE.DoubleSide,
      map: texture(1024, 256, (c) => {
        c.fillStyle = "#2a1a12";
        c.fillRect(0, 0, 1024, 256);
        for (let y = -1; y < 6; y++)
          for (let x = 0; x < 33; x++) {
            c.save();
            c.translate(x * 32 + (y % 2 ? 16 : 0), y * 46 + 22);
            c.rotate(Math.PI / 4);
            c.strokeStyle = "#d79f4b";
            c.lineWidth = 3;
            c.strokeRect(-9, -9, 18, 18);
            c.fillStyle = "#e8cf9a";
            c.fillRect(-3, -3, 6, 6);
            c.restore();
          }
        c.fillStyle = "#cf9433";
        c.fillRect(0, 238, 1024, 18);
      }),
    }),
  );
  cloth.scale.set(0.99, 0.86, 1.06);
  cloth.position.set(0, 0.54, -0.2);
  cloth.rotation.x = -0.3;
  const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.062, 14, 80), new THREE.MeshStandardMaterial({ color: "#cf9433", roughness: 0.7 }));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.06;
  band.scale.set(1, 1, 1.3);
  band.castShadow = true;
  cloth.add(band);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), band.material);
  knot.position.set(0.98, 0.1, 0.1);
  knot.scale.set(0.7, 0.9, 0.8);
  cloth.add(knot);
  cloth.castShadow = true;
  skull.castShadow = true;
  const stand = turned(
    [[0, -2.2], [0.8, -2.2], [0.82, -2.08], [0.62, -2.0], [0.3, -1.92], [0.24, -1.7], [0.36, -1.52], [0.3, -1.35], [0.4, -1.1], [0.44, -0.8], [0, -0.7]],
    new THREE.MeshStandardMaterial({ color: "#7c4220", roughness: 0.5 }),
  );
  stand.position.z = -0.2;
  const head = new THREE.Group();
  head.add(skull, face, cloth);
  creator.add(head, stand);
  creator.position.set(0, 2.2, -0.35);
  forStill.build = () => creator.clone(true);

  // Two masks wait on pegs.
  const peg = (x: number, y: number) => {
    const p = turned([[0, 0], [0.05, 0], [0.05, 0.34], [0.085, 0.38], [0.07, 0.44], [0, 0.46]], new THREE.MeshStandardMaterial({ color: "#7c4220", roughness: 0.6 }), 20);
    p.rotation.x = Math.PI / 2;
    p.position.set(x, y, -2.6);
    return p;
  };
  const make = (look: Look) => {
    const m = mask(look);
    m.traverse((o) => (o.castShadow = true));
    return m;
  };
  const masks = { one: make("one"), two: make("two") };
  const home = { one: new THREE.Vector3(), two: new THREE.Vector3() };
  const pegs = { one: peg(0, 0), two: peg(0, 0) };
  let homeScale = 0.62;

  // Tools, paint and shavings.
  const tools = new THREE.Group();
  [0.05, 0.09, 0.13].forEach((w, i) => {
    const t = chisel(w);
    t.rotation.set(Math.PI / 2, 0, -0.5 - i * 0.16);
    t.position.set(-1.9 - i * 0.34, 0.08, 0.85 - i * 0.05);
    tools.add(t);
  });
  const m = mallet();
  m.rotation.set(0, 0.5, Math.PI / 2);
  m.position.set(-2.9, 0.26, -0.55);
  tools.add(m);
  const paints = new THREE.Group();
  ["#cf3f22", "#dd9a1c", "#1f5a4c"].forEach((colour, i) => {
    const p = pot(colour);
    p.position.set(1.75 + i * 0.62, 0, 0.45 - (i % 2) * 0.55);
    paints.add(p);
  });
  const b1 = brush("#cf3f22");
  b1.position.set(1.75, 0.2, 0.45);
  b1.rotation.set(-0.35, 0, -0.45);
  const b2 = brush("#1f5a4c");
  b2.position.set(3.7, 0.05, 0.75);
  b2.rotation.set(Math.PI / 2, 0, 1.1);
  paints.add(b1, b2);
  const chips = Array.from({ length: 34 }, (_, i) => {
    const s = shaving(i);
    const r = random(i * 37 + 5);
    const near = i < 26;
    s.position.set((near ? -2.4 : 1.6) + (r() - 0.5) * (near ? 5.4 : 5), 0.07 + r() * 0.05, 0.2 + (r() - 0.45) * 2.1);
    s.rotation.set(r() * 6, r() * 6, r() * 6);
    s.scale.setScalar(0.8 + r() * 0.9);
    return s;
  });

  // Facts hang from nails along the bench edge, each tied to the creator by a red thread.
  const nails = [0, 1, 2, 3].map(() => {
    const n = turned([[0, 0], [0.03, 0], [0.03, 0.1], [0.06, 0.1], [0.05, 0.13], [0, 0.14]], new THREE.MeshStandardMaterial({ color: "#d9b36a", metalness: 0.8, roughness: 0.35 }), 16);
    n.rotation.x = Math.PI / 2;
    return n;
  });
  const PALE = "#ecd3a4";
  const known = KNOWN.map((f) => tag(f, PALE));
  const fresh = tag(NEW_WALLET, "#f1ead6");
  const tier = tag(TIER, "#e0a32c");
  // The old wallet is still there, turned over, with no thread to the creator.
  const covered = tag(COVERED, "#16483c", "#f3e6c6");
  const signs = { creator: sign("Meme creator", 1.6), one: sign("Proof: 1 launch", 1.75), two: sign("Proof: 2 launches", 1.95) };
  const threadMaterial = new THREE.MeshStandardMaterial({ color: "#b3270f", roughness: 0.85 });
  const threads = nails.map(() => new THREE.Mesh(new THREE.BufferGeometry(), threadMaterial));
  const cut = nails.map(() => ({ v: 1 }));
  room.add(wall, bench, apron, creator, masks.one, masks.two, pegs.one, pegs.two, tools, paints, ...chips, ...nails, ...threads);
  for (const t of [...known, fresh, tier, covered]) room.add(t.swing);
  room.add(signs.creator, signs.one, signs.two);
  // Louvres of a window out of frame: they only cast shadows, on the wall away from the headline.
  const louvres = new THREE.Group();
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (let i = 0; i < 9; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.13, 0.04), unseen);
    bar.position.y = i * 0.3;
    bar.castShadow = true;
    louvres.add(bar);
  }
  for (const x of [-1.7, 0, 1.7]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 0.04), unseen);
    post.position.set(x, 1.2, 0);
    post.castShadow = true;
    louvres.add(post);
  }
  room.add(louvres);
  fresh.swing.visible = tier.swing.visible = covered.swing.visible = false;

  const slot: THREE.Vector3[] = nails.map(() => new THREE.Vector3());
  let focusX = 0;
  let narrow = false;
  let signScale = 1;

  const layout = (s: Stage) => {
    const ratio = s.width / s.height;
    narrow = ratio < 0.85;
    const short = s.height < 520;
    const cam = s.camera;
    // Fit the scene by height on wide screens, by width on phones.
    const viewH = narrow ? 10 : short ? 7.2 : 6.9;
    cam.fov = 24;
    const dist = viewH / 2 / Math.tan((cam.fov * Math.PI) / 360) + 1.5;
    const centerY = narrow ? 0.2 : short ? 0.88 : 1.05;
    cam.position.set(0, centerY + 2.1, dist);
    cam.lookAt(0, centerY, 0);
    const halfW = (viewH / 2) * ratio;
    focusX = narrow ? -0.55 : halfW * 0.24;
    creator.position.x = focusX;
    creator.scale.setScalar(narrow ? 0.86 : 1);
    creator.position.y = narrow ? 1.89 : 2.2;
    tools.position.x = narrow ? -0.2 : focusX - 0.6;
    paints.position.x = narrow ? -0.9 : focusX;
    paints.scale.setScalar(narrow ? 0.8 : 1);
    b1.visible = !narrow;
    louvres.position.set(halfW * 0.1, 3.4, 3.2);
    homeScale = narrow ? 0.42 : 0.62;
    const back = 1.2; // the wall sits deeper, so things there drift toward the centre
    const mx = narrow ? 1.28 * back : halfW * 0.72 * back;
    home.one.set(narrow ? mx : mx - 1.0, narrow ? 2.86 : short ? 3.1 : 3.5, -2.2);
    home.two.set(narrow ? mx : mx + 1.0, narrow ? 1.42 : short ? 2.5 : 2.85, -2.2);
    for (const k of ["one", "two"] as const) {
      pegs[k].position.set(home[k].x, home[k].y + 0.62 * homeScale, -2.6);
      if (current !== k) {
        masks[k].position.copy(home[k]);
        masks[k].scale.setScalar(homeScale);
        masks[k].rotation.set(0.06, k === "one" ? -0.18 : -0.24, k === "one" ? 0.05 : -0.05);
      } else dress(k);
    }
    signs.one.position.set(home.one.x, home.one.y - 1.3 * homeScale - 0.24, -2.5);
    signs.two.position.set(home.two.x, home.two.y - 1.3 * homeScale - 0.24, -2.5);
    signScale = narrow ? 0.86 : 1;
    signs.one.scale.setScalar(signScale);
    signs.two.scale.setScalar(narrow ? 0.86 : 1);
    signs.creator.position.set(focusX, narrow ? 0.42 : 0.3, narrow ? 1.1 : 0.72);
    signs.creator.rotation.x = -0.12;
    const inner = halfW * 0.93;
    const short2 = short ? 1.27 : 1.12;
    const spread = Math.min(inner - 0.8 * short2, 5.4);
    slot.forEach((p, i) => {
      if (narrow) p.set(i % 2 ? 0.96 : -0.96, i < 2 ? -0.2 : -1.42, 1.62);
      else p.set(-spread + (i * 2 * spread) / 3, -0.16, 1.74);
      nails[i]!.position.set(p.x, p.y, 1.58);
    });
    const size = narrow ? 1.04 : Math.min(short2, spread / 2.5);
    for (const t of known) t.board.parent!.scale.setScalar(size);
    fresh.swing.scale.setScalar(size);
    tier.swing.scale.setScalar(size);
    covered.swing.scale.setScalar(size);
    known.forEach((t, i) => t.swing.position.copy(slot[i]!));
    fresh.swing.position.copy(slot[0]!);
    tier.swing.position.copy(slot[1]!);
    covered.swing.position.copy(slot[2]!);
    threads.forEach((mesh, i) => {
      const p = slot[i]!;
      const from = new THREE.Vector3(focusX, 0.5, 0.1);
      const mid = new THREE.Vector3((focusX + p.x) / 2, 0.05, 0.9);
      const edge = new THREE.Vector3(p.x, 0.03, 1.66);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, new THREE.Vector3(focusX + (p.x - focusX) * 0.12, 0.12, 0.5), mid, edge, new THREE.Vector3(p.x, -0.18, 1.75)]), 60, 0.017, 6);
    });
  };

  const worn = { pos: new THREE.Vector3(), scale: 1.03 };
  function dress(k: "one" | "two") {
    worn.pos.set(creator.position.x, creator.position.y, creator.position.z + 0.14 * creator.scale.x);
    masks[k].position.copy(worn.pos);
    masks[k].scale.setScalar(worn.scale * creator.scale.x);
    masks[k].rotation.set(0, 0, 0);
  }

  const kick = (t: Tag, by: number) => (t.speed += by);

  function wear(choice: Worn) {
    const quick = calm ? 0 : 1;
    if (choice === "two") {
      // One record at tier 2 after the testnet run, and the registry wants three.
      if (current !== "bare") wear("bare");
      const k = masks.two;
      const near = new THREE.Vector3(creator.position.x + 0.5, creator.position.y + 0.1, 1.5);
      gsap.killTweensOf([k.position, k.rotation, k.scale]);
      if (!quick) return;
      gsap
        .timeline()
        .to(k.position, { x: near.x, y: near.y, z: near.z, duration: 0.75, ease: "power2.inOut" })
        .to(k.scale, { x: 0.95, y: 0.95, z: 0.95, duration: 0.75 }, 0)
        .to(k.rotation, { z: -0.24, y: -0.1, duration: 0.1, yoyo: true, repeat: 5 }, 0.75)
        .to(k.position, { x: home.two.x, y: home.two.y, z: home.two.z, duration: 0.8, ease: "power2.inOut" }, 1.45)
        .to(k.scale, { x: homeScale, y: homeScale, z: homeScale, duration: 0.8 }, 1.45)
        .to(k.rotation, { x: 0.06, y: -0.24, z: -0.05, duration: 0.6 }, 1.7);
      return;
    }
    if (choice === current) return;
    current = choice;
    // The board names a mask that hangs there, so it goes when the mask does.
    gsap.delayedCall(choice === "one" ? 0 : 0.9 * quick, () => (signs.one.visible = pegs.one.visible = current !== "one"));
    const k = masks.one;
    gsap.killTweensOf([k.position, k.rotation, k.scale]);
    if (choice === "one") {
      const to = new THREE.Vector3(creator.position.x, creator.position.y, creator.position.z + 0.14 * creator.scale.x);
      const s = worn.scale * creator.scale.x;
      gsap
        .timeline()
        .to(k.position, { x: to.x + 0.25, y: to.y + 0.2, z: 1.7, duration: 0.7 * quick, ease: "power2.inOut" })
        .to(k.scale, { x: s, y: s, z: s, duration: 0.7 * quick, ease: "power2.inOut" }, 0)
        .to(k.rotation, { x: 0, y: -0.5, z: 0, duration: 0.4 * quick }, 0)
        .to(k.rotation, { y: 0, duration: 0.4 * quick }, 0.45 * quick)
        .to(k.position, { x: to.x, y: to.y, z: to.z, duration: 0.38 * quick, ease: "power3.in" })
        .add(() => {
          gsap.fromTo(head.rotation, { x: -0.09 }, { x: 0, duration: 0.7 * quick, ease: "elastic.out(1,0.4)" });
          chips.forEach((c, i) => i % 3 === 0 && gsap.fromTo(c.position, { y: 0.08 }, { y: 0.32, duration: 0.18 * quick, yoyo: true, repeat: 1 }));
        });
      [0, 1, 2].forEach((i) => drop(i, (0.95 + i * 0.13) * quick));
      gsap.delayedCall(1.35 * quick, () => arrive(fresh, 0));
      gsap.delayedCall(1.6 * quick, () => arrive(tier, 1));
      gsap.delayedCall(1.85 * quick, () => arrive(covered, 2, false));
      gsap.delayedCall(1.1 * quick, () => kick(known[3]!, 1.4));
    } else {
      gsap
        .timeline()
        .to(k.position, { z: 1.6, y: "+=0.25", duration: 0.35 * quick, ease: "power2.out" })
        .to(k.position, { x: home.one.x, y: home.one.y, z: home.one.z, duration: 0.75 * quick, ease: "power2.inOut" })
        .to(k.scale, { x: homeScale, y: homeScale, z: homeScale, duration: 0.75 * quick }, "<")
        .to(k.rotation, { x: 0.06, y: -0.18, z: 0.05, duration: 0.6 * quick }, "<");
      leave(fresh);
      leave(tier);
      leave(covered);
      [0, 1, 2].forEach((i) => gsap.delayedCall((0.45 + i * 0.14) * quick, () => arrive(known[i]!, i)));
    }
  }

  function drop(i: number, delay: number) {
    const t = known[i]!;
    const quick = calm ? 0 : 1;
    gsap.killTweensOf([t.swing.position, t.swing.rotation, cut[i]!]);
    gsap.to(cut[i]!, { v: 0, duration: 0.4 * quick, delay });
    gsap.to(t.swing.position, { y: "-=5", x: `+=${(i - 1) * 0.3}`, duration: 0.75 * quick, delay: delay + 0.12 * quick, ease: "power2.in", onComplete: () => void (t.swing.visible = false) });
    gsap.to(t.swing.rotation, { z: (i - 1.2) * 0.9, duration: 0.75 * quick, delay: delay + 0.12 * quick });
  }
  function leave(t: Tag) {
    gsap.killTweensOf(t.swing.position);
    gsap.to(t.swing.position, { y: "-=5", duration: calm ? 0 : 0.6, ease: "power2.in", onComplete: () => void (t.swing.visible = false) });
  }
  function arrive(t: Tag, i: number, tied = true) {
    const p = slot[i]!;
    gsap.killTweensOf([t.swing.position, t.swing.rotation]);
    t.swing.visible = true;
    t.swing.rotation.set(0, 0, 0);
    t.swing.position.set(p.x, p.y - 3.2, p.z + 0.25);
    gsap.to(t.swing.position, { y: p.y, z: p.z, duration: calm ? 0 : 0.55, ease: "back.out(1.4)" });
    if (tied) gsap.to(cut[i]!, { v: 1, duration: calm ? 0 : 0.6 });
    kick(t, i % 2 ? 1.8 : -1.8);
  }

  const pointer = new THREE.Vector2(9, 9);
  const eased = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let hover: Worn | null = null;
  let st: Stage;

  const hit = (event: PointerEvent): Worn | null => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(pointer, st.camera);
    if (ray.intersectObject(masks.one).length) return current === "one" ? "bare" : "one";
    if (ray.intersectObject(masks.two).length) return "two";
    if (ray.intersectObject(head).length) return current === "one" ? "bare" : "one";
    known.forEach((t) => t.swing.visible && ray.intersectObject(t.swing).length && kick(t, event.movementX * 0.03));
    return null;
  };
  canvas.addEventListener("pointermove", (e) => {
    hover = hit(e);
    canvas.style.cursor = hover ? "pointer" : "";
  });
  canvas.addEventListener("click", (e) => {
    const choice = hit(e as PointerEvent);
    if (choice) hero.onPick(choice);
  });

  st = stage(canvas, layout, (s, time, dt) => {
    eased.x += ((Math.abs(pointer.x) > 1 ? 0 : pointer.x) - eased.x) * 0.05;
    eased.y += ((Math.abs(pointer.y) > 1 ? 0 : pointer.y) - eased.y) * 0.05;
    if (!calm) {
      head.rotation.y = eased.x * 0.16;
      if (current === "one" && !gsap.isTweening(masks.one.position)) masks.one.rotation.y = head.rotation.y;
      s.camera.position.x = eased.x * 0.35;
      gobo.position.x = Math.sin(time * 0.35) * 0.05;
      sun.target.position.x = focusX + Math.sin(time * 0.4) * 0.05;
      (["one", "two"] as const).forEach((k, i) => {
        if (current !== k && !gsap.isTweening(masks[k].position)) masks[k].rotation.z = (i ? -0.05 : 0.05) + Math.sin(time * 1.1 + i * 2) * (hover === k ? 0.07 : 0.018);
      });
    }
    for (const [i, t] of [...known, fresh, tier, covered].entries()) {
      if (!t.swing.visible) continue;
      const breeze = calm ? 0 : Math.sin(time * 0.9 + i * 1.7) * 0.12;
      t.speed += (-t.angle * 26 + breeze - t.speed * 2.1) * dt;
      t.angle += t.speed * dt;
      if (!gsap.isTweening(t.swing.rotation)) t.swing.rotation.z = calm ? 0 : t.angle * 0.5;
    }
    threads.forEach((mesh, i) => {
      const n = mesh.geometry.index?.count ?? 0;
      mesh.geometry.setDrawRange(0, Math.floor((n * cut[i]!.v) / 36) * 36);
    });
  });
  const { scene, renderer } = st;
  renderer.toneMappingExposure = 1.02;
  scene.environmentIntensity = 0.55;
  scene.add(room);

  // Morning light through a louvred window, kept to the right so the headline stays calm.
  const sun = new THREE.SpotLight("#ffe9c4", 420, 40, 0.5, 0.35, 2);
  sun.position.set(-5.5, 9.5, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  const gobo = new THREE.Object3D();
  room.add(gobo);
  scene.add(sun, sun.target);
  sun.target.position.set(focusX, 1.6, -0.5);
  const fill = new THREE.DirectionalLight("#dfeee6", 0.9);
  fill.position.set(5, 3, 7);
  scene.add(fill);
  return hero;
}
