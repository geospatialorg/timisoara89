// Treptele din fața Catedralei (PLAN §9.2): un loc central al zilelor de 17–18 decembrie, desenat volumetric,
// ca clădirile iconice. Poziția vine din gazetar (fața de nord); dimensiunile sînt aproximative (de verificat).
// Oamenii (și petele) de pe trepte stau la înălțimea treptei lor: vezi inaltimeTrepte.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { materialCladiri, materialContur } from './cladiri';

export interface Trepte {
  nume: string; x: number; z: number; ux: number; uz: number;
  latime: number; adancime: number; trepte: number; inaltime: number; nota: string;
}

let lista: Trepte[] = [];

/** Cît se ridică solul în (x, z) din cauza treptelor (0 în afara lor). */
export function inaltimeTrepte(x: number, z: number): number {
  for (const t of lista) {
    const dx = x - t.x, dz = z - t.z;
    const a = dx * t.ux + dz * t.uz;          // spre esplanadă, de la zid
    const b = dx * -t.uz + dz * t.ux;         // de-a lungul zidului
    if (a < -2 || a > t.adancime || Math.abs(b) > t.latime / 2) continue;
    const i = Math.min(t.trepte - 1, Math.floor(((t.adancime - Math.max(a, 0)) / t.adancime) * t.trepte));
    return ((i + 1) * t.inaltime) / t.trepte;
  }
  return 0;
}

export function construiesteTrepte(date: Trepte[], baza: (x: number, z: number) => number): THREE.Group {
  lista = date;
  const grup = new THREE.Group();
  grup.name = 'trepte';
  const mat = materialCladiri();
  const matC = materialContur();
  matC.uniforms.uOpacitate = { value: 0.7 };
  for (const t of date) {
    const h = t.inaltime / t.trepte, adanc = t.adancime / t.trepte;
    // fiecare treaptă: o cutie de la zid pînă la marginea ei, cu fundația sub sol
    const parti = Array.from({ length: t.trepte }, (_, i) => {
      const d = t.adancime - i * adanc + 2; // +2 m sub zid, ca să nu rămînă fantă
      const sus = (i + 1) * h, jos = -3;
      return new THREE.BoxGeometry(t.latime - i * 0.3, sus - jos, d).translate(0, (sus + jos) / 2, d / 2 - 2).toNonIndexed();
    });
    const g = mergeGeometries(parti)!;
    g.rotateY(Math.atan2(t.ux, t.uz));
    const y0 = baza(t.x, t.z);
    g.translate(t.x, 0, t.z);
    const n = g.attributes.position.count;
    g.setAttribute('aBaza', new THREE.BufferAttribute(new Float32Array(n).fill(y0), 1));
    g.setAttribute('aStatus', new THREE.BufferAttribute(new Float32Array(n).fill(4), 1));
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 10; m.frustumCulled = false; m.name = 'trepte';
    const e = new THREE.EdgesGeometry(g, 28);
    const ne = e.attributes.position.count;
    e.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ne * 3).map((_, i) => (i % 3 === 0 ? 1 : 0)), 3));
    e.setAttribute('aBaza', new THREE.BufferAttribute(new Float32Array(ne).fill(y0), 1));
    e.setAttribute('aStatus', new THREE.BufferAttribute(new Float32Array(ne).fill(4), 1));
    const l = new THREE.LineSegments(e, matC);
    l.renderOrder = 12; l.frustumCulled = false;
    grup.add(m, l);
  }
  return grup;
}
