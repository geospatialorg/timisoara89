// Clădirile iconice, doar volumetric (PLAN §4.3): corpuri extrudate cu acoperiș teșit,
// turnuri cu coif, cupole. Specificația: cercetare/date/cladiri_iconice.json → (build) data/iconice.json.
import * as THREE from 'three';
import earcut from 'earcut';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { materialCladiri, materialContur } from './cladiri';

export interface Corp { inel: number[]; goluri: number[][]; hJos?: number; hCornisa: number; hCoama: number; acoperis: string }
export interface Turn { x: number; z: number; latime: number; adancime: number; rotatie: number; hBaza: number; hCorp: number; coif: string; hCoif: number }
export interface Cupola { x: number; z: number; diametru: number; hBaza: number; hTambur: number; hCupola: number }
export interface SpecIconica { id: string; nume: string; baza: number; ascunde: string[]; corpuri: Corp[]; turnuri: Turn[]; cupole: Cupola[]; estimat: boolean }

const ADINCIRE = -3;

function ariaSemn(xz: ArrayLike<number>) {
  let A = 0;
  const n = xz.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    A += xz[i * 2] * xz[j * 2 + 1] - xz[j * 2] * xz[i * 2 + 1];
  }
  return A / 2;
}

/** Inel decalat spre interior cu d (decalaj „miter” pe bisectoare, limitat). */
function decalajInterior(xz: number[], d: number): number[] {
  const n = xz.length / 2, out: number[] = [];
  const s = ariaSemn(xz) > 0 ? 1 : -1; // interiorul e la stînga muchiilor dacă aria > 0
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n, q = (i + 1) % n;
    const ax = xz[i * 2] - xz[p * 2], az = xz[i * 2 + 1] - xz[p * 2 + 1];
    const bx = xz[q * 2] - xz[i * 2], bz = xz[q * 2 + 1] - xz[i * 2 + 1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    // normalele spre interior
    const n1x = (-az / la) * s, n1z = (ax / la) * s, n2x = (-bz / lb) * s, n2z = (bx / lb) * s;
    let mx = n1x + n2x, mz = n1z + n2z;
    const lm = Math.hypot(mx, mz) || 1; mx /= lm; mz /= lm;
    const k = Math.min(d / Math.max(mx * n1x + mz * n1z, 0.35), d * 2.5);
    out.push(xz[i * 2] + mx * k, xz[i * 2 + 1] + mz * k);
  }
  return out;
}

function geometrieCorp(c: Corp): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  const tri = (a: number[], b: number[], d: number[]) => {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const v = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = u.cross(v).normalize();
    if (n.y < -0.01) n.negate();
    pos.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) nor.push(n.x, n.y, n.z);
  };
  const inele = [c.inel, ...c.goluri];
  const jos = c.hJos ?? ADINCIRE;
  // pereți
  for (const [ri, inel] of inele.entries()) {
    const n = inel.length / 2;
    const s = (ariaSemn(inel) > 0 ? 1 : -1) * (ri > 0 ? -1 : 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const x0 = inel[i * 2], z0 = inel[i * 2 + 1], x1 = inel[j * 2], z1 = inel[j * 2 + 1];
      let nx = (z1 - z0) * s, nz = -(x1 - x0) * s;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const q = [[x0, jos, z0], [x1, jos, z1], [x1, c.hCornisa, z1], [x0, c.hCornisa, z0]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); nor.push(nx, 0, nz); }
    }
  }
  const flat = (r: number[], h: number) => {
    const all = [...r]; const holes: number[] = [];
    const tris = earcut(all, holes.length ? holes : null, 2);
    for (let i = 0; i < tris.length; i += 3) {
      tri([all[tris[i] * 2], h, all[tris[i] * 2 + 1]], [all[tris[i + 1] * 2], h, all[tris[i + 1] * 2 + 1]], [all[tris[i + 2] * 2], h, all[tris[i + 2] * 2 + 1]]);
    }
  };
  if (c.hJos !== undefined && c.hJos > ADINCIRE) {
    const t = earcut(c.inel, null, 2);
    for (let i = 0; i < t.length; i += 3) {
      const a = [c.inel[t[i] * 2], jos, c.inel[t[i] * 2 + 1]], b = [c.inel[t[i + 1] * 2], jos, c.inel[t[i + 1] * 2 + 1]], d = [c.inel[t[i + 2] * 2], jos, c.inel[t[i + 2] * 2 + 1]];
      pos.push(...a, ...b, ...d); for (let k = 0; k < 3; k++) nor.push(0, -1, 0);
    }
  }
  const hAcop = c.hCoama - c.hCornisa;
  if (c.acoperis === 'plat' || hAcop < 0.5 || c.goluri.length) {
    // acoperiș plat (cu goluri: curți interioare); pantele nu se construiesc peste curți
    const all = [...c.inel]; const holes: number[] = [];
    for (const g of c.goluri) { holes.push(all.length / 2); all.push(...g); }
    const tris = earcut(all, holes.length ? holes : null, 2);
    const h = c.goluri.length ? c.hCornisa + hAcop * 0.5 : c.hCornisa;
    if (c.goluri.length && hAcop >= 0.5) {
      // pereții urcă pînă la jumătatea acoperișului, ca volum aproximativ al mansardei
      for (const [ri, inel] of inele.entries()) {
        const n = inel.length / 2, s = (ariaSemn(inel) > 0 ? 1 : -1) * (ri > 0 ? -1 : 1);
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const x0 = inel[i * 2], z0 = inel[i * 2 + 1], x1 = inel[j * 2], z1 = inel[j * 2 + 1];
          let nx = (z1 - z0) * s, nz = -(x1 - x0) * s; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          const q = [[x0, c.hCornisa, z0], [x1, c.hCornisa, z1], [x1, h, z1], [x0, h, z0]];
          for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); nor.push(nx, 0, nz); }
        }
      }
    }
    for (let i = 0; i < tris.length; i += 3) {
      tri([all[tris[i] * 2], h, all[tris[i] * 2 + 1]], [all[tris[i + 1] * 2], h, all[tris[i + 1] * 2 + 1]], [all[tris[i + 2] * 2], h, all[tris[i + 2] * 2 + 1]]);
    }
  } else {
    // acoperiș teșit: inelul exterior la cornișă, inelul decalat la coamă
    const A = Math.abs(ariaSemn(c.inel));
    let P = 0; const n = c.inel.length / 2;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; P += Math.hypot(c.inel[j * 2] - c.inel[i * 2], c.inel[j * 2 + 1] - c.inel[i * 2 + 1]); }
    const panta = c.acoperis === 'mansarda' ? 0.45 : c.acoperis === 'cupola' ? 0.7 : 1.0;
    const d = Math.min(hAcop * panta, (0.24 * 4 * A) / P);
    const ins = decalajInterior(c.inel, d);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = [c.inel[i * 2], c.hCornisa, c.inel[i * 2 + 1]], b = [c.inel[j * 2], c.hCornisa, c.inel[j * 2 + 1]];
      const a2 = [ins[i * 2], c.hCoama, ins[i * 2 + 1]], b2 = [ins[j * 2], c.hCoama, ins[j * 2 + 1]];
      tri(a, b, b2); tri(a, b2, a2);
    }
    flat(ins, c.hCoama);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

function profilBulb(r: number, h: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    // bulb baroc: se umflă peste baza turnului, apoi se strînge într-o vîrf subțire
    const w = r * (0.75 + 0.75 * Math.sin(Math.PI * Math.min(t / 0.62, 1)) * (t < 0.62 ? 1 : 0)) * (t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38 * 0.92);
    pts.push(new THREE.Vector2(Math.max(w, 0.05), t * h));
  }
  return pts;
}

function geometrieTurn(t: Turn): THREE.BufferGeometry {
  const parti: THREE.BufferGeometry[] = [];
  const corp = new THREE.BoxGeometry(t.latime, t.hCorp - ADINCIRE, t.adancime);
  corp.translate(0, (t.hCorp + ADINCIRE) / 2 + t.hBaza * 0, 0);
  parti.push(corp.toNonIndexed());
  const r = Math.max(t.latime, t.adancime) / 2;
  let coif: THREE.BufferGeometry | null = null;
  switch (t.coif) {
    case 'piramida': coif = new THREE.ConeGeometry(r * Math.SQRT2, t.hCoif, 4, 1).rotateY(Math.PI / 4); break;
    case 'con': coif = new THREE.ConeGeometry(r, t.hCoif, 20, 1); break;
    case 'fleșă': case 'flesa': case 'fleşă': coif = new THREE.ConeGeometry(r * 0.55, t.hCoif, 8, 1); break;
    case 'bulb': coif = new THREE.LatheGeometry(profilBulb(r * 0.95, t.hCoif), 20).translate(0, -t.hCoif / 2, 0); break;
    case 'cupola': coif = new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, t.hCoif / r, 1).translate(0, -t.hCoif / 2, 0); break;
    default: coif = null;
  }
  if (coif && t.hCoif > 0) {
    coif.translate(0, t.hCorp + t.hCoif / 2, 0);
    parti.push(coif.index ? coif.toNonIndexed() : coif);
  }
  const g = mergeGeometries(parti.map(curata))!;
  g.rotateY(-t.rotatie * Math.PI / 180);
  g.translate(t.x, t.hBaza, t.z);
  return g;
}

function geometrieCupola(c: Cupola): THREE.BufferGeometry {
  const r = c.diametru / 2;
  const tambur = new THREE.CylinderGeometry(r, r, Math.max(c.hTambur, 0.1), 24, 1, true).translate(0, c.hTambur / 2, 0);
  const calota = new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, Math.max(c.hCupola, 0.1) / r, 1).translate(0, c.hTambur, 0);
  const g = mergeGeometries([tambur.toNonIndexed(), calota.toNonIndexed()].map(curata))!;
  g.translate(c.x, c.hBaza, c.z);
  return g;
}

/** Păstrează doar position + normal, ca geometriile să se poată uni. */
function curata(g: THREE.BufferGeometry) {
  const n = new THREE.BufferGeometry();
  n.setAttribute('position', g.attributes.position);
  if (!g.attributes.normal) g.computeVertexNormals();
  n.setAttribute('normal', g.attributes.normal);
  return n;
}

export interface Iconice { grup: THREE.Group; spec: SpecIconica[]; ascunse: Set<string> }

export async function incarcaIconice(): Promise<Iconice> {
  const grup = new THREE.Group();
  grup.name = 'iconice';
  const r = await fetch('data/iconice_app.json');
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return { grup, spec: [], ascunse: new Set() };
  const spec: SpecIconica[] = await r.json();
  const ascunse = new Set<string>();
  const mat = materialCladiri();
  const matC = materialContur();
  matC.uniforms.uOpacitate = { value: 0.7 };
  for (const s of spec) {
    const parti = [...s.corpuri.map(geometrieCorp), ...s.turnuri.map(geometrieTurn), ...s.cupole.map(geometrieCupola)].map(curata);
    if (!parti.length) continue;
    const g = mergeGeometries(parti)!;
    const n = g.attributes.position.count;
    g.setAttribute('aBaza', new THREE.BufferAttribute(new Float32Array(n).fill(s.baza), 1));
    g.setAttribute('aStatus', new THREE.BufferAttribute(new Float32Array(n).fill(4), 1));
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 10; m.frustumCulled = false; m.name = s.id;
    const e = new THREE.EdgesGeometry(g, 28);
    const ne = e.attributes.position.count;
    e.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ne * 3).map((_, i) => (i % 3 === 0 ? 1 : 0)), 3));
    e.setAttribute('aBaza', new THREE.BufferAttribute(new Float32Array(ne).fill(s.baza), 1));
    e.setAttribute('aStatus', new THREE.BufferAttribute(new Float32Array(ne).fill(4), 1));
    const l = new THREE.LineSegments(e, matC);
    l.renderOrder = 12; l.frustumCulled = false;
    grup.add(m, l);
    s.ascunde.forEach((id) => ascunse.add(id));
  }
  return { grup, spec, ascunse };
}
