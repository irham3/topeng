/** A carved mask in bone, with a lacquer coat that can be drawn over one half. The shape is one height field. */
import * as THREE from "three";

/** A soft bump centred on (cx, cy). */
const g = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
/** Smoothstep. */
const ss = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TOP = 1.3,
  CHIN = 1.42;

function outline(a: number) {
  const c = Math.abs(Math.cos(a)),
    s = Math.sin(a);
  if (s >= 0) return 1 / (c ** 2.3 + (s / TOP) ** 2.3) ** (1 / 2.3);
  return 1 / (c ** 1.86 + (-s / CHIN) ** 1.86) ** (1 / 1.86);
}
const lidLow = (x: number) => 0.07 + 0.035 * ss(0.15, 0.8, x) - 0.02 * Math.sin(Math.PI * ss(0.16, 0.76, x));
const lidTop = (x: number) => lidLow(x) + 0.062 * Math.sin(Math.PI * ss(0.15, 0.78, x)) ** 0.75;
const mouthY = (x: number) => -0.72 + 0.34 * x * x - 0.018 * Math.exp(-((x / 0.05) ** 2));
const browY = (x: number) => 0.405 + 0.125 * Math.sin(ss(0.0, 1.0, x) * Math.PI * 0.95) - 0.05 * ss(0.5, 0.95, x);

/** Forehead band: a carved diadem with a row of lozenges, as on Panji masks. */
function band(x: number, y: number) {
  const base = 0.8 - 0.17 * x * x + 0.13 * Math.exp(-((x / 0.17) ** 2));
  const d = y - base;
  let z = 0.05 * (ss(-0.012, 0.012, d) - ss(0.205, 0.235, d));
  const inBand = ss(0.02, 0.05, d) * ss(0.195, 0.165, d);
  const u = x / 0.128,
    f = u - Math.round(u);
  const loz = Math.max(0, 1 - Math.abs(f) * 2.5 - Math.abs(d - 0.108) / 0.072);
  z += inBand * 0.075 * Math.min(1, loz * 2.2) ** 0.8;
  z -= 0.018 * Math.exp(-(((d - 0.028) / 0.009) ** 2)) + 0.018 * Math.exp(-(((d - 0.188) / 0.009) ** 2));
  return z;
}

function height(px: number, y: number) {
  const x = Math.abs(px);
  const r = Math.min(0.9995, Math.hypot(px, y) / outline(Math.atan2(y, px)));
  let z = 0.78 * (1 - r ** 2.5) ** 0.56;
  // Brow plane falling into the nose in one line.
  const along = ss(0.42, -0.22, y);
  const w = 0.05 + 0.062 * along;
  z += (0.045 + 0.27 * along ** 1.15) * Math.exp(-((x / w) ** 2.4)) * ss(-0.335, -0.255, y) * ss(0.56, 0.32, y);
  z += 0.105 * g(x, y, 0.108, -0.235, 0.055, 0.06);
  z -= 0.03 * g(x, y, 0.19, -0.2, 0.035, 0.08);
  // Brow: a crisp upper edge that drops into the socket.
  const by = browY(x),
    bw = ss(0.05, 0.14, x) * ss(0.95, 0.72, x);
  z += 0.05 * bw * ss(by - 0.075, by - 0.03, y) * ss(by + 0.085, by, y);
  z -= 0.085 * g(x, y, 0.4, 0.2, 0.3, 0.115) * ss(by + 0.01, by - 0.06, y);
  // Heavy lid over a downcast eye.
  z += 0.105 * g(x, y, 0.45, 0.115, 0.27, 0.105);
  const lt = lidTop(x),
    eyeOn = ss(0.13, 0.2, x) * ss(0.82, 0.74, x);
  z -= 0.026 * eyeOn * Math.exp(-(((y - lt - 0.066) / 0.013) ** 2));
  z += 0.02 * eyeOn * Math.exp(-(((y - lt - 0.02) / 0.02) ** 2));
  z += 0.014 * eyeOn * Math.exp(-(((y - lidLow(x) + 0.022) / 0.018) ** 2));
  // Cheek and the soft hollow under it.
  z += 0.075 * g(x, y, 0.52, -0.2, 0.26, 0.21);
  z -= 0.05 * g(x, y, 0.5, -0.66, 0.2, 0.24);
  // Closed mouth.
  const m = mouthY(x),
    lw = ss(0.345, 0.2, x);
  z += 0.05 * g(x, y, 0, -0.69, 0.33, 0.17);
  z += 0.072 * lw * Math.exp(-(((y - m - 0.052) / 0.042) ** 2));
  z += 0.092 * ss(0.29, 0.12, x) * Math.exp(-(((y - m + 0.068) / 0.052) ** 2));
  z -= 0.06 * ss(0.4, 0.3, x) * Math.exp(-(((y - m) / 0.016) ** 2));
  z -= 0.02 * g(x, y, 0, -0.485, 0.03, 0.085);
  z -= 0.03 * g(x, y, 0, -0.89, 0.2, 0.045);
  z += 0.085 * g(x, y, 0, -1.08, 0.2, 0.15);
  z += band(x, y) * ss(0.985, 0.93, r);
  return z;
}

function shell(n = 340) {
  const N = n + 1,
    pos = new Float32Array(N * N * 3),
    nor = new Float32Array(N * N * 3),
    col = new Float32Array(N * N * 3),
    idx: number[] = [];
  const e = 0.0035,
    H = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = (i / n) * 2 - 1,
        v = (j / n) * 2 - 1;
      const dx = u * Math.sqrt(1 - (v * v) / 2),
        dy = v * Math.sqrt(1 - (u * u) / 2);
      const k = outline(Math.atan2(dy, dx)) * 0.996,
        x = dx * k,
        y = dy * k,
        a = j * N + i,
        z = height(x, y);
      H[a] = z;
      pos.set([x, y, z], a * 3);
      const fx = (height(x + e, y) - height(x - e, y)) / (2 * e),
        fy = (height(x, y + e) - height(x, y - e)) / (2 * e),
        l = Math.hypot(fx, fy, 1);
      nor.set([-fx / l, -fy / l, 1 / l], a * 3);
      if (i < n && j < n) idx.push(a, a + 1, a + N + 1, a, a + N + 1, a + N);
    }
  // Cavity shade: how far a point lies below its neighbours at two radii.
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let c = 0;
      for (const [R, k] of [
        [5, 7],
        [13, 3.2],
      ] as const) {
        let s = 0,
          m = 0;
        for (let q = 0; q < 12; q++) {
          const A = (q * Math.PI) / 6,
            I = Math.round(i + Math.cos(A) * R),
            J = Math.round(j + Math.sin(A) * R);
          if (I >= 0 && J >= 0 && I < N && J < N) {
            s += H[J * N + I]!;
            m++;
          }
        }
        if (m > 11) c += Math.max(0, s / m - H[j * N + i]!) * k;
      }
      const v = 1 - Math.min(0.62, c);
      col.set([v, v * (0.985 + 0.015 * v), v * (0.96 + 0.04 * v)], (j * N + i) * 3);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}
function rim() {
  const pos: number[] = [],
    idx: number[] = [],
    n = 260;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2,
      k = outline(a),
      c = Math.cos(a),
      s = Math.sin(a);
    const z0 = height(c * k * 0.996, s * k * 0.996);
    for (const [q, z] of [
      [0.996, z0],
      [1.006, z0 - 0.03],
      [1.004, -0.05],
      [0.965, -0.075],
      [0.93, -0.03],
    ] as const)
      pos.push(c * k * q, s * k * q, z);
    if (i < n)
      for (let m = 0; m < 4; m++) {
        const b = i * 5 + m;
        idx.push(b, b + 1, b + 6, b, b + 6, b + 5);
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const COMMON = `
uniform mat3 normalMatrix; uniform float uCoat; uniform vec3 uLac;
varying vec3 vP;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float grain(vec3 p){return n3(vec3(p.x*34.+n3(p*3.)*3.,p.y*2.6,p.z*34.))*.6+n3(p*vec3(90.,9.,90.))*.4;}
float coat(){float edge=vP.x-.004-.0045*(n3(vec3(vP.y*26.,2.,1.))-.5);float front=mix(1.55,-1.6,uCoat)+.07*(n3(vP*7.)-.5);return smoothstep(-.004,.004,edge)*smoothstep(front-.012,front+.012,vP.y);}
`;
/** Bone with fine grain; the coat covers the buyer-facing half from the forehead down. */
function boneMaterial(front: boolean) {
  const u = { uCoat: { value: 0 }, uLac: { value: new THREE.Color("#8f130c") } };
  const m = new THREE.MeshPhysicalMaterial({
    color: "#ded5c4",
    roughness: 0.62,
    vertexColors: front,
    clearcoat: front ? 1 : 0,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.8,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + COMMON)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float gr=grain(vP); float ct=coat();
        vec3 bone=diffuseColor.rgb*(.90+.16*gr);
        vec3 lac=uLac*(${front ? "vColor.r*.75+.25" : "1."})*(.93+.1*gr);
        diffuseColor.rgb=mix(bone,lac,ct);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.6+.25*gr,.36,ct);")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {vec3 q=vP; float e=.004; float a=grain(q); vec3 d=vec3(grain(q+vec3(e,0,0))-a,grain(q+vec3(0,e,0))-a,0.)/e; normal=normalize(normal-normalMatrix*d*.00115*(1.-.75*ct));}`,
      )
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n" + (front ? "material.clearcoat*=ct;" : ""));
  };
  return { m, u };
}

let S: THREE.BufferGeometry | undefined, R: THREE.BufferGeometry | undefined;
export function makeMask() {
  S ??= shell();
  R ??= rim();
  const front = boneMaterial(true),
    side = boneMaterial(false);
  // Eye slits are cut out of the surface.
  const cut = (mat: THREE.Material) => {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      prev.call(mat, s, r);
      s.fragmentShader = s.fragmentShader.replace(
        "void main() {",
        `void main() {
    {float x=abs(vP.x); float t=smoothstep(.15,.8,x); float s1=smoothstep(.16,.76,x); float s2=smoothstep(.15,.78,x);
     float lo=.07+.035*t-.02*sin(3.14159*s1); float hi=lo+.062*pow(max(sin(3.14159*s2),0.),.75);
     if(x>.165&&x<.765&&vP.y>lo&&vP.y<hi) discard;}`,
      );
    };
  };
  cut(front.m);
  const back = new THREE.MeshStandardMaterial({ color: "#6d6355", roughness: 0.95, side: THREE.BackSide });
  back.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;");
  };
  cut(back);
  const grp = new THREE.Group(),
    a = new THREE.Mesh(S, front.m),
    b = new THREE.Mesh(S, back),
    c = new THREE.Mesh(R, side.m);
  a.castShadow = a.receiveShadow = c.castShadow = true;
  grp.add(a, b, c);
  const uniforms = [front.u, side.u];
  return {
    group: grp,
    set coat(v: number) {
      for (const u of uniforms) u.uCoat.value = v;
    },
    get coat() {
      return front.u.uCoat.value;
    },
  };
}

/** The person behind it: a smooth head and neck in dark stone, with no features. */
export function makeHead() {
  const pts = (
    [
      [0.02, -2.75],
      [0.98, -2.75],
      [1.02, -2.7],
      [1.0, -2.62],
      [0.74, -2.4],
      [0.55, -2.1],
      [0.47, -1.75],
      [0.47, -1.45],
      [0.56, -1.22],
      [0.74, -0.92],
      [0.88, -0.5],
      [0.96, -0.05],
      [0.985, 0.35],
      [0.94, 0.75],
      [0.8, 1.08],
      [0.56, 1.32],
      [0.28, 1.44],
      [0.001, 1.47],
    ] as [number, number][]
  ).map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(140), 128);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      z = p.getZ(i),
      k = ss(-1.7, -0.6, y);
    p.setZ(i, z * (1 + 0.1 * k) - (z > 0 ? 0.1 * k * z : 0) - 0.08 * (1 - k));
  }
  geo.computeVertexNormals();
  const m = new THREE.MeshPhysicalMaterial({ color: "#2a2826", roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.9 });
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Studio light: one large soft key from the upper left, a weak fill, a rim strip. */
export function studio(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const env = new THREE.Scene();
  env.background = new THREE.Color("#57534d");
  const soft = (w: number, h: number, x: number, y: number, z: number, k: number, c = "#fff") => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  soft(5, 6, -6, 5, 5, 9, "#fff6e9");
  soft(1.3, 8, 7, 1, 2.5, 7, "#f2f5ff");
  soft(8, 3, 0, 8, -2, 3.2);
  soft(9, 5, 0, -6, 4, 0.9, "#d9d2c6");
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.03).texture;
  scene.environmentIntensity = 0.62;
  pm.dispose();
  const key = new THREE.DirectionalLight("#fff2e0", 2.7);
  key.position.set(-4.4, 4.6, 5.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 18 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 7;
  scene.add(key);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
}
