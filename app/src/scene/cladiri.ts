// Clădirile orașului din 1989 (OSM + Overture, filtrate cu status_1989; PLAN §4.1–4.2).
// Aceeași geometrie servește harta (amprente plate) și scena 3D: în shader, fiecare vîrf
// are înălțimea relativă în position.y și „crește” din amprentă în jurul punctului vizat.
import * as THREE from 'three';
import earcut from 'earcut';
import { incarcaPachet, type Pachet } from '../core/pack';
import { CEATA, ZGOMOT, uniformeComune } from '../render/glsl';

export const STATUS = { probabil: 0, necunoscut: 1, suspect: 2, dupa1989: 3, confirmat: 4, inlocuit: 9 } as const;

/** Uniformele care controlează ridicarea clădirilor, comune cu volumele iconice. */
export const uniformeCladiri = {
  uFocus: { value: new THREE.Vector2(0, 0) },
  uRaza: { value: 1200 },
  uRidicare: { value: 0 },
  uSoare: { value: new THREE.Vector3(-0.5, 0.75, 0.45).normalize() },
  uNoapte: { value: 0 },
  uVerificare: { value: 0 },
  // punctul privit în scenă (grupul din focus): ce stă între cameră și el devine translucid
  uTinta: { value: new THREE.Vector3() },
  uRazaTinta: { value: 12 },
  uTranslucid: { value: 0 },
};

const VARF = /* glsl */ `
  attribute float aBaza;
  attribute float aStatus;
  uniform vec2 uFocus;
  uniform float uRaza;
  uniform float uRidicare;
  varying vec3 vLume;
  varying vec3 vNormala;
  varying float vStatus;
  varying float vInalt;
  float factorRidicare(vec2 p) {
    float d = distance(p, uFocus);
    float lat = 260.0;
    float k = clamp((uRidicare * (uRaza + lat) - d) / lat, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    return d < uRaza ? k : 0.0;
  }
  void main() {
    vec4 w = modelMatrix * vec4(position.x, 0.0, position.z, 1.0);
    float k = factorRidicare(w.xz);
    w.y = aBaza + position.y * k + 0.25 * (1.0 - k);
    vLume = w.xyz;
    vNormala = normal;
    vStatus = aStatus;
    vInalt = position.y * k;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

/**
 * Clădirile dintre cameră și punctul privit devin translucide (rarefiere în model Bayer, fără sortare).
 * Zona e un con de la cameră spre țintă, mai larg lîngă țintă, cu margini moi.
 */
const TRANSLUCID = /* glsl */ `
  uniform vec3 uTinta;
  uniform float uRazaTinta;
  uniform float uTranslucid;
  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer8(vec2 a) { return (bayer2(0.25 * a) * 0.25 + bayer2(0.5 * a)) * 0.25 + bayer2(a); }
  // 1 = opac; pînă la ~0.15 pe linia dintre cameră și țintă
  float opacitateFocus(vec3 p, float inalt) {
    if (uTranslucid < 0.01 || inalt < 0.6) return 1.0; // amprentele plate și solul rămîn
    vec3 ab = uTinta - cameraPosition;
    float s = dot(p - cameraPosition, ab) / dot(ab, ab);
    if (s <= 0.0 || s >= 1.0) return 1.0;
    float r = uRazaTinta * (0.3 + 0.7 * s);
    float d = distance(p, cameraPosition + ab * s);
    float k = 1.0 - smoothstep(r * 0.55, r, d);
    k *= smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.96, 1.0, s));
    return 1.0 - 0.85 * k * uTranslucid;
  }
  void rarefiere(float o) {
    if (o < 0.999 && bayer8(gl_FragCoord.xy) > o) discard;
  }
`;

const ASCUNDE = /* glsl */ `
  uniform float uVerificare;
  bool ascuns(float s) {
    if (uVerificare > 0.5) return false;
    return s > 1.5 && s < 3.5 || s > 8.5;
  }
  vec3 culoareVerificare(float s, vec3 c) {
    if (uVerificare < 0.5) return c;
    if (s < 0.5) return vec3(0.45);
    if (s < 1.5) return vec3(0.75);
    if (s < 2.5) return vec3(0.82, 0.25, 0.22);
    if (s < 3.5) return vec3(0.55, 0.05, 0.05);
    if (s < 4.5) return vec3(0.2, 0.2, 0.2);
    return vec3(0.3, 0.45, 0.8);
  }
`;

export function materialCladiri() {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniformeComune, ...uniformeCladiri },
    vertexShader: VARF,
    fragmentShader: /* glsl */ `
      uniform vec3 uSoare;
      uniform float uNoapte;
      varying vec3 vLume;
      varying vec3 vNormala;
      varying float vStatus;
      varying float vInalt;
      ${ZGOMOT}
      ${CEATA}
      ${ASCUNDE}
      ${TRANSLUCID}
      // linii de hașură ancorate în obiect; se sting în gri cînd devin mai fine decît un pixel
      float linii(float s, float grosime) {
        float w = fwidth(s);
        float d = abs(fract(s) - 0.5) * 2.0;
        float l = 1.0 - smoothstep(1.0 - grosime - w, 1.0 - grosime + w, 1.0 - d);
        return mix(l, grosime, smoothstep(0.35, 0.7, w));
      }
      void main() {
        if (ascuns(vStatus)) discard;
        rarefiere(opacitateFocus(vLume, vInalt));
        vec3 n = normalize(vNormala);
        vec3 hirtie = vec3(0.86, 0.84, 0.79);
        vec3 cerneala = vec3(0.23, 0.22, 0.2);
        vec3 c;
        if (n.y > 0.5) {
          // acoperiș / amprentă: gri plin, puțin mai închis decît hîrtia
          // mai deschis pe acoperișurile ridicate decît pe amprentele de pe hartă
          float ridicat = clamp((vInalt - 1.0) / 6.0, 0.0, 1.0);
          c = mix(vec3(0.6, 0.585, 0.55), vec3(0.76, 0.745, 0.71), ridicat);
          c *= 0.96 + 0.06 * fbm(vLume.xz * 0.3);
        } else {
          float lum = max(dot(n, uSoare), 0.0);
          float ton = 0.32 + 0.6 * lum;                 // 0 = întuneric, 1 = lumină
          float intuneric = 1.0 - ton;
          vec2 t = vec2(-n.z, n.x);
          float u = dot(vLume.xz, t);
          float v = vLume.y;
          float h1 = linii((u + v) / 0.85, 0.18 + 0.5 * intuneric);
          float h2 = intuneric > 0.45 ? linii((u - v) / 0.85, 0.15 + 0.6 * (intuneric - 0.45)) : 0.0;
          float h3 = intuneric > 0.62 ? linii(v / 0.6, 0.2) : 0.0;
          float m = clamp(h1 * 0.55 + h2 * 0.5 + h3 * 0.4, 0.0, 1.0);
          c = mix(hirtie * (0.88 + 0.12 * ton), cerneala, m * 0.8);
          c *= 0.97 + 0.05 * zgomot(vLume.xz * 2.0 + vLume.y);
        }
        c = culoareVerificare(vStatus, c);
        c = mix(c, c * 0.32, uNoapte);
        gl_FragColor = vec4(aplicaCeata(c, vLume), 1.0);
      }`,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function materialContur() {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniformeComune, ...uniformeCladiri, uOpacitate: { value: 0.55 } },
    vertexShader: VARF,
    fragmentShader: /* glsl */ `
      uniform float uOpacitate;
      uniform float uNoapte;
      varying vec3 vLume;
      varying vec3 vNormala;
      varying float vStatus;
      varying float vInalt;
      ${CEATA}
      ${ASCUNDE}
      ${TRANSLUCID}
      void main() {
        if (ascuns(vStatus)) discard;
        float o = opacitateFocus(vLume, vInalt);
        vec3 c = mix(vec3(0.2, 0.19, 0.17), vec3(0.05), uNoapte);
        gl_FragColor = vec4(aplicaCeata(c, vLume), uOpacitate * o * o);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

export interface Cladiri {
  grup: THREE.Group;
  pachet: Pachet;
  /** Construiește pereții și muchiile verticale în jurul punctului (x, z). */
  ridicaZiduri(x: number, z: number, raza: number): void;
  ascundeOsm(ids: Set<string>): void;
}

export async function incarcaCladiri(): Promise<Cladiri> {
  const p = await incarcaPachet('data/oras/cladiri');
  const fr = p.t.featInel as Uint32Array, iv = p.t.inelVert as Uint32Array, xy = p.t.xy as Float32Array;
  const H = p.t.h as Float32Array, B = p.t.baza as Float32Array;
  const S = new Float32Array(p.t.status as Uint8Array);
  const CX = p.t.cx as Float32Array, CZ = p.t.cz as Float32Array;
  const N = p.meta.nr;

  // ---- acoperișuri / amprente (toate clădirile)
  let nv = 0, nt = 0;
  const tri: number[][] = new Array(N);
  for (let f = 0; f < N; f++) {
    const r0 = fr[f], r1 = fr[f + 1], v0 = iv[r0], v1 = iv[r1];
    const goluri: number[] = [];
    for (let r = r0 + 1; r < r1; r++) goluri.push(iv[r] - v0);
    tri[f] = earcut(xy.subarray(v0 * 2, v1 * 2), goluri.length ? goluri : null, 2);
    nv += v1 - v0; nt += tri[f].length;
  }
  const pos = new Float32Array(nv * 3), baza = new Float32Array(nv), st = new Float32Array(nv), nor = new Float32Array(nv * 3);
  const idx = new Uint32Array(nt);
  const vertStart = new Uint32Array(N + 1); // indexul primului vîrf al clădirii în geometria acoperișurilor
  let o = 0, oi = 0;
  for (let f = 0; f < N; f++) {
    const v0 = iv[fr[f]], v1 = iv[fr[f + 1]];
    vertStart[f] = o;
    for (const t of tri[f]) idx[oi++] = o + t;
    for (let v = v0; v < v1; v++, o++) {
      pos[o * 3] = xy[v * 2]; pos[o * 3 + 1] = H[f]; pos[o * 3 + 2] = xy[v * 2 + 1];
      nor[o * 3 + 1] = 1; baza[o] = B[f]; st[o] = S[f];
    }
  }
  vertStart[N] = o;
  const gAcop = new THREE.BufferGeometry();
  gAcop.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  gAcop.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  gAcop.setAttribute('aBaza', new THREE.BufferAttribute(baza, 1));
  const atStatusAcop = new THREE.BufferAttribute(st, 1);
  gAcop.setAttribute('aStatus', atStatusAcop);
  gAcop.setIndex(new THREE.BufferAttribute(idx, 1));

  // ---- contururile acoperișurilor (toate clădirile)
  const cpos = new Float32Array(nv * 6), cb = new Float32Array(nv * 2), cs = new Float32Array(nv * 2), cn = new Float32Array(nv * 6);
  let c = 0;
  const contStart = new Uint32Array(N + 1);
  for (let f = 0; f < N; f++) {
    contStart[f] = c;
    for (let r = fr[f]; r < fr[f + 1]; r++) {
      const a = iv[r], b = iv[r + 1];
      for (let v = a; v < b; v++) {
        const w = v + 1 < b ? v + 1 : a;
        cpos.set([xy[v * 2], H[f], xy[v * 2 + 1], xy[w * 2], H[f], xy[w * 2 + 1]], c * 3);
        cn[c * 3 + 1] = 1; cn[c * 3 + 4] = 1;
        cb[c] = cb[c + 1] = B[f]; cs[c] = cs[c + 1] = S[f];
        c += 2;
      }
    }
  }
  contStart[N] = c;
  const gCont = new THREE.BufferGeometry();
  gCont.setAttribute('position', new THREE.BufferAttribute(cpos.subarray(0, c * 3), 3));
  gCont.setAttribute('normal', new THREE.BufferAttribute(cn.subarray(0, c * 3), 3));
  gCont.setAttribute('aBaza', new THREE.BufferAttribute(cb.subarray(0, c), 1));
  const atStatusCont = new THREE.BufferAttribute(cs.subarray(0, c), 1);
  gCont.setAttribute('aStatus', atStatusCont);

  const grup = new THREE.Group();
  grup.name = 'cladiri';
  const mat = materialCladiri();
  const matC = materialContur();
  const acop = new THREE.Mesh(gAcop, mat);
  acop.renderOrder = 10; acop.frustumCulled = false;
  const cont = new THREE.LineSegments(gCont, matC);
  cont.renderOrder = 12; cont.frustumCulled = false;
  grup.add(acop, cont);

  const ziduri = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  ziduri.renderOrder = 10; ziduri.frustumCulled = false;
  const muchii = new THREE.LineSegments(new THREE.BufferGeometry(), matC);
  muchii.renderOrder = 12; muchii.frustumCulled = false;
  grup.add(ziduri, muchii);

  const ADINCIRE = -3; // pereții coboară sub teren, ca să nu rămînă goluri pe pantă

  function ridicaZiduri(x: number, z: number, raza: number) {
    const r2 = (raza + 80) ** 2;
    const sel: number[] = [];
    let nE = 0;
    for (let f = 0; f < N; f++) {
      if ((CX[f] - x) ** 2 + (CZ[f] - z) ** 2 > r2) continue;
      if (S[f] > 1.5 && S[f] < 3.5) continue;
      sel.push(f);
      nE += iv[fr[f + 1]] - iv[fr[f]];
    }
    const P = new Float32Array(nE * 12), Nn = new Float32Array(nE * 12), Bz = new Float32Array(nE * 4), St = new Float32Array(nE * 4);
    const I = new Uint32Array(nE * 6);
    const MP = new Float32Array(nE * 6), MN = new Float32Array(nE * 6), MB = new Float32Array(nE * 2), MS = new Float32Array(nE * 2);
    let e = 0, m = 0;
    for (const f of sel) {
      for (let r = fr[f]; r < fr[f + 1]; r++) {
        const a = iv[r], b = iv[r + 1];
        // orientarea inelului (aria cu semn în planul x–z)
        let A = 0;
        for (let v = a; v < b; v++) {
          const w = v + 1 < b ? v + 1 : a;
          A += xy[v * 2] * xy[w * 2 + 1] - xy[w * 2] * xy[v * 2 + 1];
        }
        const gaura = r > fr[f];
        const semn = (A > 0 ? 1 : -1) * (gaura ? -1 : 1);
        for (let v = a; v < b; v++) {
          const w = v + 1 < b ? v + 1 : a;
          const x0 = xy[v * 2], z0 = xy[v * 2 + 1], x1 = xy[w * 2], z1 = xy[w * 2 + 1];
          let nx = (z1 - z0) * semn, nz = -(x1 - x0) * semn;
          const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          const h = H[f];
          P.set([x0, ADINCIRE, z0, x1, ADINCIRE, z1, x1, h, z1, x0, h, z0], e * 12);
          for (let k = 0; k < 4; k++) { Nn[e * 12 + k * 3] = nx; Nn[e * 12 + k * 3 + 2] = nz; Bz[e * 4 + k] = B[f]; St[e * 4 + k] = S[f]; }
          I.set([e * 4, e * 4 + 1, e * 4 + 2, e * 4, e * 4 + 2, e * 4 + 3], e * 6);
          MP.set([x0, ADINCIRE, z0, x0, h, z0], m * 3);
          MN[m * 3 + 1] = MN[m * 3 + 4] = 0; MN[m * 3] = MN[m * 3 + 3] = nx; MN[m * 3 + 2] = MN[m * 3 + 5] = nz;
          MB[m] = MB[m + 1] = B[f]; MS[m] = MS[m + 1] = S[f];
          m += 2; e++;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('aBaza', new THREE.BufferAttribute(Bz, 1));
    g.setAttribute('aStatus', new THREE.BufferAttribute(St, 1));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    ziduri.geometry.dispose(); ziduri.geometry = g;
    const gm = new THREE.BufferGeometry();
    gm.setAttribute('position', new THREE.BufferAttribute(MP, 3));
    gm.setAttribute('normal', new THREE.BufferAttribute(MN, 3));
    gm.setAttribute('aBaza', new THREE.BufferAttribute(MB, 1));
    gm.setAttribute('aStatus', new THREE.BufferAttribute(MS, 1));
    muchii.geometry.dispose(); muchii.geometry = gm;
  }

  /** Clădirile OSM înlocuite de volume iconice nu se mai desenează (status 9). */
  function ascundeOsm(ids: Set<string>) {
    const tipuri = p.t.osmTip as Uint8Array, osm = p.t.osmId as Uint32Array;
    for (let f = 0; f < N; f++) {
      if (!tipuri[f] || !ids.has(`${tipuri[f] === 1 ? 'way' : 'relation'}/${osm[f]}`)) continue;
      S[f] = STATUS.inlocuit;
      for (let v = vertStart[f]; v < vertStart[f + 1]; v++) st[v] = STATUS.inlocuit;
      for (let v = contStart[f]; v < contStart[f + 1]; v++) (atStatusCont.array as Float32Array)[v] = STATUS.inlocuit;
    }
    atStatusAcop.needsUpdate = true; atStatusCont.needsUpdate = true;
  }

  return { grup, pachet: p, ridicaZiduri, ascundeOsm };
}
