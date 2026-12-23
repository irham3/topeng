/** The rack in 3D. Behind it each mask shows its mark; in front they are the same. */
import * as THREE from "three";
import gsap from "gsap";
import { calm } from "./env.ts";
import { inside, mask } from "./face.ts";
import type { View } from "./rack.ts";
import { stage, turned } from "./world.ts";

export function drawRack(canvas: HTMLCanvasElement, picks: HTMLElement, marks: readonly string[]): View {
  const holders = marks.map((mark) => {
    const holder = new THREE.Group();
    const own = [inside(mark), inside(mark, true)] as const;
    const m = mask("one", own[0]);
    m.traverse((o) => (o.castShadow = true));
    m.rotation.y = Math.PI;
    holder.add(m);
    return { holder, m, own };
  });
  let order = marks.map((_, i) => i);
  let mine = 0;
  let across = 8;
  const at = (place: number) => {
    const row = Math.floor(place / across);
    const rows = 8 / across;
    return { x: ((place % across) - (across - 1) / 2) * 2.45, y: rows === 1 ? 0 : 1.55 - row * 3.1 };
  };
  const rails = [0, 1].map(() => {
    const rail = turned([[0, -14], [0.075, -14], [0.075, 14], [0, 14]], new THREE.MeshStandardMaterial({ color: "#a3662f", roughness: 0.6 }), 20);
    rail.rotation.z = Math.PI / 2;
    return rail;
  });
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 18),
    new THREE.ShadowMaterial({ color: "#0d0502", opacity: 0.55 }),
  );
  back.position.z = -1.7;
  back.receiveShadow = true;
  const s = stage(
    canvas,
    (st) => {
      across = st.width < 700 ? 4 : 8;
      picks.style.setProperty("--across", String(across));
      const need = across === 8 ? 19.9 : 9.9;
      const byWidth = need / (st.width / st.height);
      const viewH = Math.max(byWidth, across === 8 ? 3.5 : 6.6);
      st.camera.fov = 9;
      st.camera.far = 200;
      st.camera.position.set(0, 0.8, viewH / 2 / Math.tan((4.5 * Math.PI) / 180));
      st.camera.lookAt(0, 0, 0);
      order.forEach((record, place) => holders[record]!.holder.position.set(at(place).x, at(place).y, 0));
      rails.forEach((r, i) => {
        r.visible = i === 0 || across === 4;
        r.position.set(0, at(i * 4).y + (across === 4 || i === 0 ? 0.62 : 0), -0.75);
      });
    },
    (_, time) => {
      if (calm) return;
      holders.forEach(({ m }, i) => (m.rotation.z = Math.sin(time * 0.9 + i * 1.3) * 0.02));
    },
  );
  s.scene.add(back, ...rails, ...holders.map((h) => h.holder));
  s.scene.environmentIntensity = 0.45;
  const lamp = new THREE.SpotLight("#ffe2b0", 1250, 60, 0.75, 0.7, 2);
  lamp.position.set(-3, 6.2, 17);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 1024);
  lamp.shadow.normalBias = 0.04;
  s.scene.add(lamp, lamp.target);
  const time = (t: number) => (calm ? 0 : t);

  return {
    pick(record) {
      holders[mine]!.m.children[1] && ((holders[mine]!.m.children[1] as THREE.Mesh).material = holders[mine]!.own[0]);
      gsap.to(holders[mine]!.holder.position, { z: 0, duration: time(0.35) });
      mine = record;
      (holders[mine]!.m.children[1] as THREE.Mesh).material = holders[mine]!.own[1];
      gsap.to(holders[mine]!.holder.position, { z: 1.15, duration: time(0.45), ease: "back.out(2)" });
    },
    async turn(next) {
      order = next;
      const tl = gsap.timeline();
      tl.to(holders[mine]!.holder.position, { z: 0, duration: time(0.25) });
      tl.to(holders.map((h) => h.m.rotation), { y: Math.PI * 2, duration: time(0.8), stagger: time(0.05), ease: "power2.inOut" });
      order.forEach((record, place) => {
        const p = holders[record]!.holder.position;
        const to = at(place);
        tl.to(p, { x: to.x, y: to.y, duration: time(0.95), ease: "power2.inOut" }, time(1.15));
        tl.to(p, { z: (place % 2 ? 1 : -0.35) * 1.1, duration: time(0.47), yoyo: true, repeat: 1, ease: "sine.inOut" }, time(1.15));
      });
      await tl;
    },
    reveal(place, record) {
      gsap.to(holders[record]!.m.rotation, { y: Math.PI * 3, duration: time(0.7), ease: "power2.inOut" });
      gsap.to(holders[record]!.holder.position, { z: 1.15, duration: time(0.5) });
      void place;
    },
    reset() {
      order = marks.map((_, i) => i);
      holders.forEach(({ holder, m }, i) => {
        gsap.to(m.rotation, { y: Math.PI, duration: time(0.7), ease: "power2.inOut" });
        gsap.to(holder.position, { ...at(i), z: 0, duration: time(0.7), ease: "power2.inOut" });
      });
    },
  };
}
