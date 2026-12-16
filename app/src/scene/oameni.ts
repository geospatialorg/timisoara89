// Oamenii (PLAN §5.2–5.3): siluete simple instanțiate.
// Demonstranții: gri, din hașuri care „fierb” (modelul se redesenează în trepte de ~10 Hz,
// cu fază diferită pentru fiecare om) — fragilitate. Forțele: brun-cazon, hașuri dese, fixe.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CEATA, ZGOMOT, uniformeComune } from '../render/glsl';
import { uniformeCladiri } from './cladiri';
import { geometrieVehicul, type TipVehicul } from './vehicule';

export interface Vehicul { tip: TipVehicul; x: number; y: number; z: number; rot: number }

export const TIP_OM = { demonstrant: 0, interventieMI: 1, armata: 2, civilSecuritate: 3, vehicul: 4, vehiculCivil: 5 } as const;

export interface Om { x: number; z: number; y: number; rot: number; tip: number; scara?: number; mers?: number }

/** Siluetă de om în haine de iarnă (~1,72 m), cu cască opțională. */
function silueta(casca: boolean): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => {
    g.rotateX(rx); g.translate(x, y, z); p.push(g.index ? g.toNonIndexed() : g);
  };
  add(new THREE.CylinderGeometry(0.075, 0.065, 0.82, 6), -0.1, 0.41, 0);          // picior stîng
  add(new THREE.CylinderGeometry(0.075, 0.065, 0.82, 6), 0.1, 0.41, 0);           // picior drept
  add(new THREE.CylinderGeometry(0.17, 0.215, 0.74, 8), 0, 1.07, 0);            // palton (se lărgește ușor în jos)
  add(new THREE.CylinderGeometry(0.13, 0.17, 0.14, 8), 0, 1.5, 0);               // umeri
  add(new THREE.CylinderGeometry(0.05, 0.045, 0.6, 5), -0.21, 1.2, 0.02, 0.08); // brațe
  add(new THREE.CylinderGeometry(0.05, 0.045, 0.6, 5), 0.21, 1.2, 0.02, 0.08);
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6), 0, 1.58, 0);              // gît
  add(new THREE.SphereGeometry(0.1, 8, 6), 0, 1.68, 0);                          // cap
  if (casca) add(new THREE.SphereGeometry(0.13, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.69, 0);
  const curat = p.map((g) => {
    const n = new THREE.BufferGeometry();
    n.setAttribute('position', g.attributes.position);
    n.setAttribute('normal', g.attributes.normal);
    return n;
  });
  return mergeGeometries(curat)!;
}

/** fix: forțele (brun, hașuri fixe). victima: un demonstrant care, din momentul aStinge, încetează să tremure și se estompează. */
function material(fix: boolean, victima = false) {
  return new THREE.ShaderMaterial({
    defines: victima ? { VICTIMA: 1 } : {},
    uniforms: { ...uniformeComune, uNoapte: uniformeCladiri.uNoapte, uRidicare: uniformeCladiri.uRidicare },
    vertexShader: /* glsl */ `
      attribute vec4 aOm;     // x, y, z, rotație
      attribute vec4 aOm2;    // tip, scară, fază, mers
      #ifdef VICTIMA
      attribute float aStinge; // momentul (în ceasul scenei) în care e lovit
      varying float vStinge;
      #endif
      uniform float uTimp;
      uniform float uRidicare;
      varying vec3 vNormala;
      varying vec3 vLume;
      varying vec3 vLocal;
      varying float vTip;
      varying float vFaza;
      void main() {
        float c = cos(aOm.w), s = sin(aOm.w);
        vec3 p = position * aOm2.y;
        // legănare mică (respirație / mers); forțele stau aproape nemișcate
        float mers = aOm2.w;
        float tt = uTimp;
        #ifdef VICTIMA
        vStinge = aStinge;
        tt = min(uTimp, aStinge);                   // după moment: nemișcat
        #endif
        float t = tt * (1.6 + mers * 2.4) + aOm2.z * 6.283;
        float viu = 1.0 - step(3.5, aOm2.x);         // vehiculele nu se leagănă
        p.x += sin(t) * 0.015 * (0.4 + mers) * step(0.8, p.y) * viu;
        p.y += abs(sin(t)) * 0.02 * mers;
        p.y *= uRidicare;                           // oamenii apar odată cu clădirile
        vec3 r = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
        vec3 n = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
        vec4 w = modelMatrix * vec4(r + aOm.xyz, 1.0);
        vLume = w.xyz; vLocal = position; vNormala = n; vTip = aOm2.x; vFaza = aOm2.z;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTimp;
      uniform float uNoapte;
      varying vec3 vNormala;
      varying vec3 vLume;
      varying vec3 vLocal;
      varying float vTip;
      varying float vFaza;
      #ifdef VICTIMA
      varying float vStinge;
      #endif
      ${ZGOMOT}
      ${CEATA}
      float linii(float s, float g) {
        float w = fwidth(s);
        float d = abs(fract(s) - 0.5) * 2.0;
        return 1.0 - smoothstep(1.0 - g - w, 1.0 - g + w, 1.0 - d);
      }
      void main() {
        vec3 n = normalize(vNormala);
        vec3 v = normalize(cameraPosition - vLume);
        vec3 L = normalize(vec3(-0.5, 0.8, 0.4));
        float ton = 0.35 + 0.55 * max(dot(n, L), 0.0);
        float contur = 1.0 - smoothstep(0.08, 0.32, abs(dot(n, v)));
        vec3 c;
        ${fix ? `
        // forțele: brun-cazon (#4f4632 … #6b5d3f), hașuri dese, paralele, fixe pe corp
        vec3 brun = mix(vec3(0.243, 0.216, 0.153), vec3(0.42, 0.365, 0.247), ton);
        if (vTip > 0.5 && vTip < 1.5 && vLocal.y > 1.62) brun = vec3(0.86, 0.85, 0.8); // căștile albe ale trupelor MI
        if (vTip > 4.5) brun = mix(vec3(0.55, 0.54, 0.51), vec3(0.8, 0.79, 0.76), ton); // troleibuze folosite ca baricadă: gri
        float h = linii((vLocal.y * 1.0 + vLocal.x * 0.4) * (vTip > 3.5 ? 14.0 : 38.0), 0.35 + 0.35 * (1.0 - ton));
        c = mix(brun, brun * 0.55, h);
        ` : `
        // demonstranții: gri, hașuri în spațiul ecranului care se redesenează în trepte
        float tPas = uTimp;
        #ifdef VICTIMA
        tPas = min(uTimp, vStinge);                 // hașura încetează să tremure
        #endif
        float pas = floor(tPas * 10.0 + vFaza * 37.0);
        float j = hash12(vec2(pas, vFaza * 91.0));
        float ung = 0.9 + (j - 0.5) * 0.35;
        vec2 q = gl_FragCoord.xy;
        float s1 = dot(q, vec2(cos(ung), sin(ung))) / 6.0 + j * 7.0;
        float s2 = dot(q, vec2(cos(ung + 1.4), sin(ung + 1.4))) / 5.5 + j * 3.0;
        float intuneric = 1.0 - ton;
        float h = linii(s1, 0.12 + 0.22 * intuneric) * 0.75 + (intuneric > 0.42 ? linii(s2, 0.12) * 0.5 : 0.0);
        float gol = step(0.78, zgomot(q / 4.0 + pas * 13.0)); // linii întrerupte, ca de creion
        vec3 gri = mix(vec3(0.66, 0.65, 0.62), vec3(0.86, 0.85, 0.82), ton);
        c = mix(gri, vec3(0.28, 0.27, 0.25), clamp(h * (1.0 - gol * 0.8), 0.0, 1.0) * 0.7);
        `}
        c = mix(c, vec3(0.18, 0.17, 0.15), contur * ${fix ? '0.8' : '0.6'});
        #ifdef VICTIMA
        // se estompează încet spre hîrtie; rămîne doar conturul, ca un desen șters
        float k = smoothstep(0.2, 1.6, uTimp - vStinge); // ~7 s reale, cu timpul încetinit
        c = mix(c, mix(vec3(0.9, 0.89, 0.86), vec3(0.45, 0.44, 0.41), contur * 0.7), k * 0.85);
        #endif
        c = mix(c, c * 0.4, uNoapte);
        gl_FragColor = vec4(aplicaCeata(c, vLume), 1.0);
      }`,
  });
}

export class Oameni {
  readonly grup = new THREE.Group();
  private demonstranti: THREE.InstancedMesh;
  private forte: THREE.InstancedMesh;
  private forteCasca: THREE.InstancedMesh;

  constructor(maxDemonstranti = 15000, maxForte = 2000) {
    const g0 = silueta(false), g1 = silueta(true);
    const mk = (g: THREE.BufferGeometry, n: number, fix: boolean) => {
      const geo = g.clone();
      geo.setAttribute('aOm', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      geo.setAttribute('aOm2', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      const m = new THREE.InstancedMesh(geo, material(fix), n);
      m.count = 0; m.frustumCulled = false; m.renderOrder = 11;
      return m;
    };
    this.demonstranti = mk(g0, maxDemonstranti, false);
    this.forte = mk(g0, maxForte, true);
    this.forteCasca = mk(g1, maxForte, true);
    this.grup.add(this.demonstranti, this.forte, this.forteCasca);
    for (const tip of ['tab', 'tanc', 'camion', 'aro', 'auto', 'pompieri', 'troleibuz'] as TipVehicul[]) {
      const m = mk(geometrieVehicul(tip), 64, true);
      this.vehicule.set(tip, m);
      this.grup.add(m);
    }
    this.grup.name = 'oameni';
  }

  private vehicule = new Map<TipVehicul, THREE.InstancedMesh>();
  private victime: THREE.InstancedMesh | null = null;
  private idVictime: string[] = [];
  readonly pozVictime = new Map<string, Om>();

  /** Victimele scenei: demonstranți ca toți ceilalți, pînă la momentul lor. */
  seteazaVictime(lista: Array<Om & { id: string }>) {
    if (!this.victime) {
      const n = 64, geo = silueta(false);
      geo.setAttribute('aOm', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      geo.setAttribute('aOm2', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      geo.setAttribute('aStinge', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      this.victime = new THREE.InstancedMesh(geo, material(false, true), n);
      this.victime.frustumCulled = false; this.victime.renderOrder = 11;
      this.grup.add(this.victime);
    }
    const m = this.victime, g = m.geometry.attributes;
    const a = g.aOm as THREE.InstancedBufferAttribute, b = g.aOm2 as THREE.InstancedBufferAttribute, st = g.aStinge as THREE.InstancedBufferAttribute;
    const ale = lista.slice(0, a.count);
    this.idVictime = ale.map((v) => v.id);
    this.pozVictime.clear();
    ale.forEach((o, i) => {
      a.setXYZW(i, o.x, o.y, o.z, o.rot);
      b.setXYZW(i, TIP_OM.demonstrant, o.scara ?? 1, (i * 0.618) % 1, 0);
      st.setX(i, 1e9);
      this.pozVictime.set(o.id, o);
    });
    a.needsUpdate = b.needsUpdate = st.needsUpdate = true;
    m.count = ale.length;
  }

  /** Momentul în care victima e lovită (în ceasul scenei, uTimp). */
  stinge(id: string, ceas: number) {
    const i = this.idVictime.indexOf(id);
    if (i < 0 || !this.victime) return;
    const st = this.victime.geometry.attributes.aStinge as THREE.InstancedBufferAttribute;
    st.setX(i, ceas); st.needsUpdate = true;
  }

  seteazaVehicule(lista: Vehicul[]) {
    for (const [tip, m] of this.vehicule) {
      const a = m.geometry.attributes.aOm as THREE.InstancedBufferAttribute;
      const b = m.geometry.attributes.aOm2 as THREE.InstancedBufferAttribute;
      const ale = lista.filter((v) => v.tip === tip).slice(0, a.count);
      ale.forEach((v, i) => { a.setXYZW(i, v.x, v.y, v.z, v.rot); b.setXYZW(i, tip === 'troleibuz' ? TIP_OM.vehiculCivil : TIP_OM.vehicul, 1, 0, 0); });
      a.needsUpdate = b.needsUpdate = true;
      m.count = ale.length;
    }
  }

  seteaza(oameni: Om[]) {
    const umple = (m: THREE.InstancedMesh, lista: Om[]) => {
      const a = m.geometry.attributes.aOm as THREE.InstancedBufferAttribute;
      const b = m.geometry.attributes.aOm2 as THREE.InstancedBufferAttribute;
      const n = Math.min(lista.length, a.count);
      lista.slice(0, n).forEach((o, i) => {
        a.setXYZW(i, o.x, o.y, o.z, o.rot);
        b.setXYZW(i, o.tip, o.scara ?? 1, (Math.sin(i * 12.9898) * 43758.5453) % 1, o.mers ?? 0);
      });
      a.needsUpdate = b.needsUpdate = true;
      m.count = n;
    };
    umple(this.demonstranti, oameni.filter((o) => o.tip === TIP_OM.demonstrant));
    umple(this.forte, oameni.filter((o) => o.tip === TIP_OM.armata || o.tip === TIP_OM.civilSecuritate));
    umple(this.forteCasca, oameni.filter((o) => o.tip === TIP_OM.interventieMI));
  }
}
