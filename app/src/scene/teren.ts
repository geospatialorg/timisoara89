// Terenul (Copernicus GLO-30, „teren aproximativ”, vezi PLAN §4.1a) și hîrtia hărții.
import * as THREE from 'three';
import { ALT_ORIGINE } from '../core/coords';
import { CEATA, ZGOMOT, uniformeComune } from '../render/glsl';

interface MetaTeren {
  latime_px: number; inaltime_px: number; rezolutie_m: number;
  extent_local: { xmin: number; xmax: number; zmin: number; zmax: number };
  alt_min_m: number; alt_max_m: number;
}

export interface Teren {
  /** Înălțimea locală (m, față de Operă) în punctul (x, z). */
  inaltime(x: number, z: number): number;
  mesh: THREE.Mesh;
  extent: MetaTeren['extent_local'];
}

export async function incarcaTeren(): Promise<Teren> {
  const meta: MetaTeren = await fetch('data/teren/teren_25m.json').then((r) => r.json());
  const buf: ArrayBuffer = await fetch('data/teren/teren_25m.u16').then((r) => r.arrayBuffer());
  const q = new Uint16Array(buf);
  const W = meta.latime_px, H = meta.inaltime_px, res = meta.rezolutie_m, e = meta.extent_local;
  const h = new Float32Array(W * H);
  const k = (meta.alt_max_m - meta.alt_min_m) / 65535;
  for (let i = 0; i < W * H; i++) h[i] = meta.alt_min_m + q[i] * k - ALT_ORIGINE;

  const inaltime = (x: number, z: number) => {
    const fx = Math.min(Math.max((x - e.xmin) / res - 0.5, 0), W - 1.001);
    const fz = Math.min(Math.max((z - e.zmin) / res - 0.5, 0), H - 1.001);
    const x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
    const i = z0 * W + x0;
    return (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - tz) + (h[i + W] * (1 - tx) + h[i + W + 1] * tx) * tz;
  };

  // Plasă cu vîrfuri în centrele celulelor; rîndul 0 = nord (z minim).
  const geo = new THREE.PlaneGeometry((W - 1) * res, (H - 1) * res, W - 1, H - 1);
  geo.rotateX(-Math.PI / 2);
  const cx = (e.xmin + e.xmax) / 2, cz = (e.zmin + e.zmax) / 2;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) + cx);
    pos.setZ(i, pos.getZ(i) + cz);
    pos.setY(i, h[i]);
  }
  // Umbrire de relief foarte discretă (exagerare ×10), coaptă în vîrfuri.
  const umbra = new Float32Array(pos.count);
  const L = new THREE.Vector3(-1, 1.2, -1).normalize();
  const n = new THREE.Vector3();
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c;
    const dx = (h[r * W + Math.min(c + 1, W - 1)] - h[r * W + Math.max(c - 1, 0)]) * 10 / (2 * res);
    const dz = (h[Math.min(r + 1, H - 1) * W + c] - h[Math.max(r - 1, 0) * W + c]) * 10 / (2 * res);
    n.set(-dx, 1, -dz).normalize();
    umbra[i] = n.dot(L) / L.y * 0.75; // ≈ 0.75 pe teren plat
  }
  geo.setAttribute('aUmbra', new THREE.BufferAttribute(umbra, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...uniformeComune,
      uHirtie: { value: new THREE.Color('#e7e2d7') },
      uNoapte: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aUmbra;
      varying float vUmbra;
      varying vec3 vLume;
      void main() {
        vUmbra = aUmbra;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vLume = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHirtie;
      uniform float uNoapte;
      varying float vUmbra;
      varying vec3 vLume;
      ${ZGOMOT}
      ${CEATA}
      void main() {
        vec2 p = vLume.xz;
        // fibre și pete de hîrtie la mai multe scări
        float f = fbm(p * 0.004) * 0.05 + fbm(p * 0.06) * 0.03 + (hash12(floor(p * 2.0)) - 0.5) * 0.015;
        vec3 c = uHirtie * (0.97 + f) * (0.93 + 0.1 * (vUmbra - 0.75) * 4.0 + 0.07);
        c = mix(c, c * 0.35, uNoapte);
        gl_FragColor = vec4(aplicaCeata(c, vLume), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 0;
  mesh.name = 'teren';
  return { inaltime, mesh, extent: e };
}
