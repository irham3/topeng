/** The hero scene: a mask is tried on, taken off, and lacquered on the half that carries the proof. */
import gsap from "gsap";
import * as THREE from "three";
import { calm } from "./env.ts";
import { makeHead, makeMask, studio } from "./mask3d.ts";

export type Origin = "old" | "new" | "topeng";
export interface Stage {
  set(origin: Origin): void;
  nudge(): void;
  /** Flips between moving and still. Returns true while still. */
  pause(): boolean;
}

const POSE = {
  topeng: { x: 0, y: 0, z: 0, rx: 0.03, ry: 0, k: 1, coat: 1 },
  new: { x: 0, y: 0, z: 0, rx: 0.03, ry: 0, k: 1, coat: 0 },
  old: { x: -0.62, y: -1.72, z: 1, rx: -0.12, ry: 0.5, k: 0.6, coat: 0 },
} satisfies Record<Origin, object>;
const FOV = 22;
/** World units from the top of the head to the bottom of the spot, and across it. */
const TALL = 4.35;
const WIDE = 2.5;

export function startStage(canvas: HTMLCanvasElement, spot: HTMLElement): Stage {
  const hero = canvas.parentElement!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 80);
  studio(renderer, scene);

  const rig = new THREE.Group();
  const mask = makeMask();
  const head = makeHead();
  head.position.z = -0.35;
  rig.add(mask.group, head);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.ShadowMaterial({ opacity: 0.3, color: "#2b241b" }));
  wall.position.z = -2.1;
  wall.receiveShadow = true;
  scene.add(rig, wall);

  const pose = { ...POSE.new };
  const look = { x: 0, y: 0 };
  const aim = { x: 0, y: 0 };
  const spin = { v: 0 };
  let paused = false;
  let visible = true;
  let time = 0;
  let last = 0;
  /** Frames still owed while nothing moves on its own. */
  let owed = 3;
  const wake = () => void (owed = 3);

  /** Lines the mask up with the empty spot the layout leaves for it. */
  const fit = () => {
    const outer = hero.getBoundingClientRect();
    const box = spot.getBoundingClientRect();
    if (!outer.width) return;
    renderer.setSize(outer.width, outer.height, false);
    camera.aspect = outer.width / outer.height;
    const unit = Math.min(box.height / TALL, box.width / WIDE);
    camera.position.z = outer.height / unit / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.far = camera.position.z + 20;
    const x = box.left - outer.left + box.width / 2;
    const y = box.top - outer.top + unit * 1.6;
    camera.setViewOffset(outer.width, outer.height, outer.width / 2 - x, outer.height / 2 - y, outer.width, outer.height);
    wake();
  };
  new ResizeObserver(fit).observe(hero);
  fit();
  new IntersectionObserver(([entry]) => (visible = !!entry?.isIntersecting)).observe(canvas);
  if (!calm) {
    addEventListener(
      "pointermove",
      (event) => {
        aim.x = (event.clientX / innerWidth - 0.5) * 0.35;
        aim.y = (event.clientY / innerHeight - 0.5) * 0.09;
      },
      { passive: true },
    );
  }

  renderer.setAnimationLoop((now: number) => {
    const step = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible || document.hidden) return;
    const still = calm || paused;
    if (still && owed <= 0) return;
    owed--;
    if (!still) {
      time += step;
      look.x += (aim.x - look.x) * 0.05;
      look.y += (aim.y - look.y) * 0.05;
    }
    rig.rotation.set(0.02 + look.y, -0.3 + Math.sin(time * 0.42) * 0.1 + look.x + spin.v, 0);
    mask.group.position.set(pose.x, pose.y, pose.z);
    mask.group.rotation.set(pose.rx, pose.ry, 0);
    mask.group.scale.setScalar(pose.k);
    mask.coat = pose.coat;
    renderer.render(scene, camera);
  });

  let change: gsap.core.Timeline | undefined;
  return {
    set(origin) {
      const { coat, ...place } = POSE[origin];
      const moves = Math.abs(place.x - pose.x) > 0.01;
      change?.kill();
      if (calm) {
        Object.assign(pose, POSE[origin]);
        return wake();
      }
      change = gsap.timeline({ onUpdate: wake });
      if (coat < pose.coat) change.to(pose, { coat, duration: 0.8, ease: "power2.inOut" }, 0);
      if (moves) change.to(pose, { z: 1.5, duration: 0.4, ease: "power2.in" }, 0).to(pose, { ...place, duration: 0.9, ease: "power3.out" }, 0.35);
      if (coat > pose.coat) change.to(pose, { coat, duration: 1.5, ease: "power1.inOut" }, moves ? 0.9 : 0.1);
    },
    nudge() {
      if (!calm) gsap.fromTo(spin, { v: 0 }, { v: 0.16, duration: 0.35, yoyo: true, repeat: 1, ease: "sine.inOut", onUpdate: wake });
    },
    pause() {
      paused = !paused;
      wake();
      return paused;
    },
  };
}
