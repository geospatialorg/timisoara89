// Petele de sînge de pe hartă (PLAN §5.5): formă din zgomot care crește organic, absorbită în hîrtie.
// Momentele fără victime au doar un reper de cerneală (un cerc subțire), nu sînge.
import * as THREE from 'three';
import { ZGOMOT } from '../render/glsl';

export const TIP_PATA = { eveniment: 0, decedat: 1, ranit: 2, reper: 3 } as const;

export interface DatePata { x: number; y: number; z: number; raza: number; minPx: number; tip: number; seed: number }

export class Pete {
  readonly mesh: THREE.Mesh;
  private t0: THREE.InstancedBufferAttribute;
  readonly uniforme = { uAcum: { value: 0 }, uMpp: { value: 10 }, uDurata: { value: 1.8 }, uScena: { value: 0 } };
  constructor(readonly date: DatePata[]) {
    const n = Math.max(date.length, 1);
    const plan = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = plan.index;
    g.setAttribute('position', plan.attributes.position);
    g.setAttribute('uv', plan.attributes.uv);
    const centru = new Float32Array(n * 3), raza = new Float32Array(n * 2), tip = new Float32Array(n * 2);
    date.forEach((d, i) => {
      centru.set([d.x, d.y, d.z], i * 3);
      raza.set([d.raza, d.minPx], i * 2);
      tip.set([d.tip, d.seed], i * 2);
    });
    g.setAttribute('aCentru', new THREE.InstancedBufferAttribute(centru, 3));
    g.setAttribute('aRaza', new THREE.InstancedBufferAttribute(raza, 2));
    g.setAttribute('aTip', new THREE.InstancedBufferAttribute(tip, 2));
    this.t0 = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1e9), 1);
    this.t0.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aT0', this.t0);
    g.instanceCount = date.length;

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforme,
      vertexShader: /* glsl */ `
        attribute vec3 aCentru;
        attribute vec2 aRaza;
        attribute vec2 aTip;
        attribute float aT0;
        uniform float uMpp;
        uniform float uScena;
        varying vec2 vUv;
        varying float vT0;
        varying vec2 vTip;
        void main() {
          vUv = uv; vT0 = aT0; vTip = aTip;
          // pe hartă: o dimensiune minimă pe ecran; în scenă: doar o urmă mică pe sol
          float r = mix(max(aRaza.x, uMpp * aRaza.y), (aTip.x < 0.5 ? min(aRaza.x * 0.3, 4.0) : aRaza.x * 0.4), uScena);
          vec3 p = aCentru + vec3(position.x * r, 0.0, position.z * r);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAcum;
        uniform float uDurata;
        uniform float uScena;
        varying vec2 vUv;
        varying float vT0;
        varying vec2 vTip;
        ${ZGOMOT}
        void main() {
          float t = uAcum - vT0;
          if (t < 0.0) discard;
          float g = clamp(t / uDurata, 0.0, 1.0);
          g = 1.0 - pow(1.0 - g, 3.0);
          vec2 p = vUv * 2.0 - 1.0;
          float s = vTip.y * 17.13;
          if (vTip.x > 2.5) {
            // reper de cerneală: un cerc subțire, ușor neregulat, care se trasează; dispare în scenă
            float rr = length(p) + (fbm(p * 3.0 + s) - 0.5) * 0.05;
            float inel = 1.0 - smoothstep(0.035, 0.075, abs(rr - 0.62));
            float unghi = atan(p.y, p.x) / 6.2831853 + 0.5;
            inel *= step(unghi, g) * (1.0 - uScena);
            if (inel <= 0.01) discard;
            gl_FragColor = vec4(vec3(0.17, 0.165, 0.155), inel * 0.85);
            return;
          }
          float r = length(p);
          float a = atan(p.y, p.x);
          float n = fbm(p * 2.3 + s) * 0.55 + fbm(vec2(cos(a), sin(a)) * 1.7 + s * 0.3) * 0.45;
          float margine = 0.82 * g * (0.62 + 0.55 * n);
          float in_ = 1.0 - smoothstep(margine - 0.035, margine, r);
          if (in_ <= 0.0) discard;
          float rama = smoothstep(margine - 0.2, margine, r);
          float uscare = clamp((t - uDurata) / 12.0, 0.0, 1.0);
          vec3 viu = vec3(0.353, 0.059, 0.059);   // #5a0f0f
          vec3 uscat = vec3(0.227, 0.031, 0.031); // #3a0808
          vec3 c = mix(viu, uscat, clamp(uscare * 0.8 + rama * 0.5, 0.0, 1.0));
          c *= 0.9 + 0.2 * fbm(p * 9.0 + s);
          float alfa = in_ * (0.78 + 0.18 * rama) * (0.88 + 0.12 * fbm(p * 14.0 - s));
          if (vTip.x > 1.5) { alfa *= 0.55; c = mix(c, vec3(0.32, 0.2, 0.18), 0.35); }
          gl_FragColor = vec4(c, alfa);
        }`,
      transparent: true,
      depthTest: true,   // obiectele transparente se desenează după clădiri: fără test, petele ar apărea peste acoperișuri
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.renderOrder = 6;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'pete';
  }

  /** Pata i apare acum (crește) sau a apărut demult (deja uscată) sau nu există încă. */
  seteaza(i: number, cand: 'acum' | 'demult' | 'ascuns', acum: number) {
    const v = cand === 'acum' ? acum : cand === 'demult' ? -1e6 : 1e9;
    if (this.t0.array[i] === v) return;
    (this.t0.array as Float32Array)[i] = v;
    this.t0.needsUpdate = true;
  }
  stare(i: number, acum: number): 'ascuns' | 'vizibil' { return this.t0.array[i] > acum ? 'ascuns' : 'vizibil'; }
}
