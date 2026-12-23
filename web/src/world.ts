/** Shared renderer setup, and the workshop props drawn in code. */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/** One canvas, drawn only while it is on screen. */
export function stage(
  canvas: HTMLCanvasElement,
  layout: (s: Stage) => void,
  tick: (s: Stage, time: number, delta: number) => void,
): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const s: Stage = { scene, camera, renderer, canvas, width: 1, height: 1 };
  const resize = () => {
    const box = canvas.parentElement!.getBoundingClientRect();
    s.width = box.width;
    s.height = box.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(box.width, box.height, false);
    camera.aspect = box.width / box.height;
    layout(s);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  let last = 0;
  const frame = (now: number) => {
    const delta = Math.min(0.05, (now - last) / 1000);
    last = now;
    tick(s, now / 1000, delta);
    renderer.render(scene, camera);
  };
  queueMicrotask(() => {
    resize();
    new ResizeObserver(resize).observe(canvas.parentElement!);
    new IntersectionObserver(([entry]) => {
      last = performance.now();
      renderer.setAnimationLoop(entry!.isIntersecting ? frame : null);
    }).observe(canvas);
  });
  return s;
}

const sheet = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
};
export const texture = sheet;

export function random(seed: number) {
  let s = (seed * 48271 + 11) % 2147483647;
  for (let i = 0; i < 6; i++) s = (s * 16807) % 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Planks running along x. */
export function planks(base: string, dark: string, light: string, rows: number, seed = 5) {
  return sheet(2048, 512, (c) => {
    const r = random(seed);
    const h = 512 / rows;
    for (let p = 0; p < rows; p++) {
      c.globalAlpha = 1;
      c.fillStyle = base;
      c.fillRect(0, p * h, 2048, h);
      c.globalAlpha = r() * 0.16;
      c.fillStyle = r() > 0.5 ? dark : light;
      c.fillRect(0, p * h, 2048, h);
      for (let i = 0; i < 60; i++) {
        c.globalAlpha = 0.04 + r() * 0.12;
        c.strokeStyle = r() > 0.3 ? dark : light;
        c.lineWidth = 0.6 + r() * 2.4;
        const y = p * h + r() * h;
        const k = r() * 9;
        c.beginPath();
        for (let x = 0; x <= 2048; x += 64) c.lineTo(x, Math.min(p * h + h, Math.max(p * h, y + Math.sin(x / 330 + k) * 5)));
        c.stroke();
      }
      c.globalAlpha = 0.5;
      c.fillStyle = dark;
      c.fillRect(0, p * h, 2048, 2);
    }
  });
}

const lathe = (points: [number, number][], material: THREE.Material, segments = 48) => {
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments),
    material,
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
export const turned = lathe;

const handleWood = new THREE.MeshStandardMaterial({ color: "#8c4a22", roughness: 0.55 });
const steel = new THREE.MeshStandardMaterial({ color: "#c9ced0", roughness: 0.28, metalness: 0.95 });
const brass = new THREE.MeshStandardMaterial({ color: "#c79433", roughness: 0.35, metalness: 0.9 });

export function chisel(width = 0.07): THREE.Group {
  const group = new THREE.Group();
  const handle = lathe([[0, 0], [0.07, 0.01], [0.085, 0.08], [0.062, 0.3], [0.072, 0.46], [0.05, 0.52], [0, 0.52]], handleWood);
  const ring = lathe([[0.052, 0.5], [0.056, 0.5], [0.052, 0.58], [0.03, 0.6]], brass);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(width, 0.62, 0.026), steel);
  blade.position.y = 0.9;
  blade.castShadow = true;
  group.add(handle, ring, blade);
  return group;
}

export function mallet(): THREE.Group {
  const group = new THREE.Group();
  const head = lathe([[0, 0], [0.24, 0.01], [0.27, 0.05], [0.23, 0.5], [0.2, 0.54], [0, 0.55]], new THREE.MeshStandardMaterial({ color: "#c98f55", roughness: 0.7 }));
  const handle = lathe([[0, 0.5], [0.06, 0.52], [0.05, 0.9], [0.075, 1.15], [0.05, 1.24], [0, 1.25]], handleWood);
  group.add(head, handle);
  return group;
}

export function pot(paint: string): THREE.Group {
  const group = new THREE.Group();
  group.add(
    lathe([[0, 0], [0.19, 0], [0.25, 0.09], [0.26, 0.26], [0.24, 0.3], [0.22, 0.27], [0.22, 0.22], [0, 0.22]], new THREE.MeshStandardMaterial({ color: "#e9e2cf", roughness: 0.6 })),
  );
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.222, 40), new THREE.MeshPhysicalMaterial({ color: paint, roughness: 0.25, clearcoat: 1 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.285;
  group.add(pool);
  return group;
}

export function brush(tip: string): THREE.Group {
  const group = new THREE.Group();
  group.add(
    lathe([[0, 0], [0.018, 0.02], [0.03, 0.7], [0.024, 0.86], [0, 0.86]], new THREE.MeshStandardMaterial({ color: "#20463d", roughness: 0.45 }), 20),
    lathe([[0.024, 0.85], [0.036, 0.87], [0.034, 1.0], [0, 1.0]], brass, 20),
    lathe([[0.032, 1.0], [0.04, 1.06], [0.02, 1.17], [0, 1.22]], new THREE.MeshStandardMaterial({ color: tip, roughness: 0.7 }), 20),
  );
  return group;
}

/** A curl of wood from the chisel. */
export function shaving(seed: number): THREE.Mesh {
  const r = random(seed * 991 + 7);
  const turns = 1.2 + r() * 1.6;
  const width = 0.05 + r() * 0.06;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= 70; i++) {
    const t = i / 70;
    const a = t * turns * Math.PI * 2;
    const q = 0.035 + 0.075 * t;
    pos.push(Math.cos(a) * q, Math.sin(a) * q, t * 0.12, Math.cos(a) * q, Math.sin(a) * q, t * 0.12 + width);
    if (i < 70) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: r() > 0.5 ? "#edcb97" : "#dcae70", roughness: 0.8, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  return mesh;
}
