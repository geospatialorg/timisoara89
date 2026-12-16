// Straturile plane ale hărții: ape, verdeață, străzi, piețe, căi ferate.
// Sînt desenate peste teren fără test de adîncime, în ordinea dată de renderOrder;
// clădirile (cu test de adîncime) vin după ele. Timișoara e plată, deci nu există dealuri
// care să acopere aceste straturi.
import * as THREE from 'three';
import earcut from 'earcut';
import { incarcaPachet, type Pachet } from '../core/pack';
import { CEATA, ZGOMOT, uniformeComune } from '../render/glsl';
import type { Teren } from '../scene/teren';

const DATE = 'data/oras/';

/** Triangulează toate poligoanele unui pachet; `val(f)` dă o valoare per element (clasă, tip). */
export function triangulare(p: Pachet, teren: Teren, ridicare: number, val?: (f: number) => number) {
  const fr = p.t.featInel as Uint32Array, iv = p.t.inelVert as Uint32Array, xy = p.t.xy as Float32Array;
  const pos: number[] = [], vals: number[] = [], idx: number[] = [];
  for (let f = 0; f < p.meta.nr; f++) {
    const r0 = fr[f], r1 = fr[f + 1];
    const v0 = iv[r0], v1 = iv[r1];
    const flat = xy.subarray(v0 * 2, v1 * 2);
    const goluri: number[] = [];
    for (let r = r0 + 1; r < r1; r++) goluri.push(iv[r] - v0);
    const tri = earcut(flat, goluri.length ? goluri : null, 2);
    const baza = pos.length / 3;
    const v = val ? val(f) : 0;
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i], z = flat[i + 1];
      pos.push(x, teren.inaltime(x, z) + ridicare, z);
      vals.push(v);
    }
    for (const t of tri) idx.push(baza + t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aVal', new THREE.Float32BufferAttribute(vals, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/** Material plat pentru straturile hărții; `culori[val]` alege culoarea, `model` adaugă hașură. */
function materialStrat(culori: string[], model: 'nimic' | 'ape' | 'puncte' = 'nimic') {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...uniformeComune,
      uCulori: { value: culori.map((c) => new THREE.Color(c)) },
      uNoapte: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aVal;
      varying float vVal;
      varying vec3 vLume;
      void main() {
        vVal = aVal;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vLume = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCulori[${culori.length}];
      uniform float uNoapte;
      varying float vVal;
      varying vec3 vLume;
      ${ZGOMOT}
      ${CEATA}
      void main() {
        vec3 c = uCulori[int(vVal + 0.5)];
        vec2 p = vLume.xz;
        ${model === 'ape' ? `
        // hașură orizontală fină, ca pe hărțile tipărite
        float l = abs(fract(p.y / 9.0) - 0.5) * 2.0;
        float w = fwidth(p.y / 9.0) * 2.0;
        c = mix(c * 0.86, c, smoothstep(0.25 - w, 0.25 + w, l));` : ''}
        ${model === 'puncte' ? `
        vec2 g = fract(p / 11.0) - 0.5;
        float d = length(g + (hash12(floor(p / 11.0)) - 0.5) * 0.4);
        c = mix(c * 0.88, c, smoothstep(0.08, 0.14, d));` : ''}
        c *= 0.98 + 0.04 * fbm(p * 0.05);
        c = mix(c, c * 0.35, uNoapte);
        gl_FragColor = vec4(aplicaCeata(c, vLume), 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export interface Straturi {
  grup: THREE.Group;
  materiale: THREE.ShaderMaterial[];
}

export async function incarcaStraturi(teren: Teren): Promise<Straturi> {
  const [ape, verde, strazi, piete, cf] = await Promise.all(
    ['ape', 'verdeata', 'strazi', 'piete', 'cale_ferata'].map((n) => incarcaPachet(DATE + n)),
  );
  const grup = new THREE.Group();
  grup.name = 'straturi';
  const materiale: THREE.ShaderMaterial[] = [];

  const adauga = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, ordine: number, nume: string) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = ordine; mesh.name = nume; mesh.frustumCulled = false;
    grup.add(mesh); materiale.push(m);
  };

  // verdeață: 0 parc, 1 pădure, 2 cimitir — doar nuanțe ale hîrtiei
  const tipV = verde.t.tip as Uint8Array;
  adauga(triangulare(verde, teren, 0.05, (f) => tipV[f]), materialStrat(['#dcd8cc', '#d3cfc2', '#d9d5ca'], 'puncte'), 1, 'verdeata');
  adauga(triangulare(ape, teren, 0.1), materialStrat(['#b8b6ad'], 'ape'), 2, 'ape');
  // străzi: clasa 0 (servicii) … 3 (magistrale); mai deschise decît hîrtia, ca pe planurile vechi
  const cls = strazi.t.clasa as Uint8Array;
  adauga(triangulare(strazi, teren, 0.15, (f) => cls[f]), materialStrat(['#efece5', '#f2efe8', '#f4f1ea', '#f6f3ed']), 3, 'strazi');
  adauga(triangulare(piete, teren, 0.2), materialStrat(['#f1eee6']), 4, 'piete');

  // căi ferate (0) și tramvai (1): linii subțiri
  const fv = cf.t.featVert as Uint32Array, xy = cf.t.xy as Float32Array, tip = cf.t.tip as Uint8Array;
  const pos: number[] = [], val: number[] = [];
  for (let f = 0; f < cf.meta.nr; f++) {
    for (let i = fv[f]; i < fv[f + 1] - 1; i++) {
      const x0 = xy[i * 2], z0 = xy[i * 2 + 1], x1 = xy[i * 2 + 2], z1 = xy[i * 2 + 3];
      pos.push(x0, teren.inaltime(x0, z0) + 0.3, z0, x1, teren.inaltime(x1, z1) + 0.3, z1);
      val.push(tip[f], tip[f]);
    }
  }
  const gl = new THREE.BufferGeometry();
  gl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gl.setAttribute('aVal', new THREE.Float32BufferAttribute(val, 1));
  const ml = materialStrat(['#4a4842', '#8c887e']);
  const linii = new THREE.LineSegments(gl, ml);
  linii.renderOrder = 5; linii.frustumCulled = false; linii.name = 'cale_ferata';
  grup.add(linii); materiale.push(ml);

  return { grup, materiale };
}
