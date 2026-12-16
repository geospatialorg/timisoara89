// Camera: hartă văzută de sus ↔ scenă 3D în perspectivă, cu zbor și înclinare continue (PLAN §1.1).
import * as THREE from 'three';

export interface StareCamera {
  x: number; z: number; y: number;   // punctul privit
  dist: number;                       // distanța de la punct
  inclinare: number;                  // radiani deasupra orizontului (π/2 = de sus)
  azimut: number;                     // 0 = privim spre nord
}

const INCLINARE_HARTA = Math.PI / 2 - 0.0015;
/** tangenta semiunghiului orizontal al unui ecran de referință (fov 32°, raport 1,25) */
const LATIME_REFERINTA = Math.tan(THREE.MathUtils.degToRad(16)) * 1.25;
/** Pe ecranele înalte (telefon vertical) unghiul vertical crește, ca scena să nu devină o fîșie îngustă. */
function fovPentru(aspect: number): number {
  if (aspect >= 1.25) return 32;
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(LATIME_REFERINTA / aspect)), 32, 58);
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Camera {
  readonly cam: THREE.PerspectiveCamera;
  s: StareCamera;
  mod: 'harta' | 'scena' = 'harta';
  private zbor: null | { de: StareCamera; la: StareCamera; scurs: number; durata: number; gata: () => void; inclinaTarziu: boolean; bolta: number } = null;
  /** în pauză zborul rămîne pe loc */
  pauzat = false;
  private ultimCadru = performance.now();
  private limiteHarta = { xmin: -7000, xmax: 7700, zmin: -6900, zmax: 6600 };
  ocupat = false; // în timpul zborurilor regizate utilizatorul nu mișcă camera
  /** cu panoul deschis în dreapta, centrul imaginii se mută în partea rămasă liberă (px) */
  decalajX = 0;
  /** pe telefon panoul e jos: centrul imaginii urcă în partea rămasă liberă (px) */
  decalajY = 0;
  /** gestul în curs a folosit două degete (ciupire): ridicarea lui nu e o atingere pe o pată */
  gestMulti = false;

  constructor(private dom: HTMLElement) {
    this.cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 5, 60000);
    this.cam.fov = fovPentru(this.cam.aspect);
    this.s = { x: 300, z: 0, y: 0, dist: 15000, inclinare: INCLINARE_HARTA, azimut: 0 };
    this.aplica();
    this.interactiuni();
  }

  setLimite(e: { xmin: number; xmax: number; zmin: number; zmax: number }) { this.limiteHarta = e; }

  /** Metri pe pixel la punctul privit (pentru petele care trebuie să rămînă vizibile pe hartă). */
  metriPePixel(): number {
    return (2 * this.s.dist * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))) / this.dom.clientHeight;
  }

  aplica() {
    const s = this.s;
    const ch = Math.cos(s.inclinare);
    this.cam.position.set(
      s.x + s.dist * ch * Math.sin(s.azimut),
      s.y + s.dist * Math.sin(s.inclinare),
      s.z + s.dist * ch * Math.cos(s.azimut),
    );
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(s.x, s.y, s.z);
    this.cam.near = Math.max(1, s.dist * 0.02);
    this.cam.far = s.dist * 6 + 20000;
    const w = this.dom.clientWidth, h = this.dom.clientHeight;
    if ((Math.abs(this.decalajX) > 0.5 || Math.abs(this.decalajY) > 0.5) && w && h) this.cam.setViewOffset(w, h, this.decalajX, this.decalajY, w, h);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }

  redimensioneaza(w: number, h: number) { this.cam.aspect = w / h; this.cam.fov = fovPentru(this.cam.aspect); this.cam.updateProjectionMatrix(); }

  /**
   * Cît trebuie depărtată camera într-o scenă ca să cuprindă în lățime cam cît cuprinde pe un ecran lat
   * (pe un telefon ținut vertical, unghiul orizontal rămîne mai îngust chiar și cu fov mărit).
   */
  factorDistanta(): number {
    const lat = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect;
    return Math.min(Math.max(Math.pow(LATIME_REFERINTA / lat, 0.6), 1), 1.6);
  }

  /** Zbor spre o stare-țintă; dacă `inclinaTarziu`, înclinarea se face doar în ultima parte (2D → 3D). */
  /** `bolta`: cît se ridică camera la mijlocul drumului (multiplu al distanței), la zborul direct între scene. */
  zboara(la: Partial<StareCamera>, durata: number, inclinaTarziu = true, bolta = 0): Promise<void> {
    return new Promise((gata) => {
      this.zbor?.gata(); // un zbor nou îl încheie pe cel în curs (cine îl aștepta poate continua)
      const de = { ...this.s };
      const tinta = { ...this.s, ...la };
      // azimutul pe drumul cel mai scurt
      tinta.azimut = de.azimut + Math.atan2(Math.sin(tinta.azimut - de.azimut), Math.cos(tinta.azimut - de.azimut));
      this.zbor = { de, la: tinta, scurs: 0, durata: durata * 1000, gata, inclinaTarziu, bolta };
    });
  }

  actualizeaza(acum: number) {
    const dt = Math.max(acum - this.ultimCadru, 0); // fără plafon: și la cadre rare zborul durează cît trebuie
    this.ultimCadru = acum;
    if (!this.zbor) return;
    const z = this.zbor;
    if (!this.pauzat) z.scurs += dt;
    const t = Math.min(z.scurs / z.durata, 1);
    const e = ease(t);
    const s = this.s;
    s.x = lerp(z.de.x, z.la.x, e); s.z = lerp(z.de.z, z.la.z, e); s.y = lerp(z.de.y, z.la.y, e);
    // distanța interpolată logaritmic: zborul „coboară” natural
    s.dist = Math.exp(lerp(Math.log(z.de.dist), Math.log(z.la.dist), e)) * (1 + z.bolta * Math.sin(Math.PI * e));
    const ti = z.inclinaTarziu ? ease(Math.min(Math.max((t - 0.55) / 0.45, 0), 1)) : ease(Math.min(t / 0.6, 1));
    s.inclinare = lerp(z.de.inclinare, z.la.inclinare, ti);
    s.azimut = lerp(z.de.azimut, z.la.azimut, ti);
    this.aplica();
    if (t >= 1) { this.zbor = null; z.gata(); }
  }

  get inZbor() { return this.zbor !== null; }

  // ---------------------------------------------------------------- interacțiuni
  private interactiuni() {
    const el = this.dom;
    let trag: null | { x: number; y: number; buton: number } = null;
    const plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const peSol = (px: number, py: number) => {
      const r = el.getBoundingClientRect();
      ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.cam);
      plan.constant = -this.s.y;
      const p = new THREE.Vector3();
      return ray.ray.intersectPlane(plan, p) ? p : null;
    };

    // indicatoarele active (mouse sau degete): un deget trage/rotește, două degete mută, apropie și rotesc
    const atingeri = new Map<number, { x: number; y: number }>();
    let doua: null | { d: number; a: number; mx: number; my: number } = null;
    const stareDoua = () => {
      const [p, q] = [...atingeri.values()];
      return { d: Math.hypot(q.x - p.x, q.y - p.y), a: Math.atan2(q.y - p.y, q.x - p.x), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
    };
    const limiteaza = () => {
      if (this.mod !== 'harta') return;
      const L = this.limiteHarta;
      this.s.x = THREE.MathUtils.clamp(this.s.x, L.xmin, L.xmax);
      this.s.z = THREE.MathUtils.clamp(this.s.z, L.zmin, L.zmax);
    };
    const deplaseaza = (x0: number, y0: number, x1: number, y1: number) => {
      const a = peSol(x0, y0), b = peSol(x1, y1);
      if (a && b) { this.s.x += a.x - b.x; this.s.z += a.z - b.z; limiteaza(); }
    };
    const zoom = (f: number, px: number, py: number) => {
      const [min, max] = this.mod === 'harta' ? [350, 17000] : [60, 1100];
      const inainte = peSol(px, py);
      const d0 = this.s.dist;
      this.s.dist = THREE.MathUtils.clamp(this.s.dist * f, min, max);
      if (inainte && this.mod === 'harta') {
        // zoom spre cursor (sau spre mijlocul dintre degete)
        const k = 1 - this.s.dist / d0;
        this.s.x += (inainte.x - this.s.x) * k; this.s.z += (inainte.z - this.s.z) * k;
        limiteaza();
      }
    };

    el.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0 && ev.button !== 2) return;
      atingeri.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (atingeri.size === 1) this.gestMulti = false;
      if (atingeri.size === 2) { this.gestMulti = true; doua = stareDoua(); trag = null; }
      if (this.ocupat || this.zbor) return;
      if (atingeri.size === 1) trag = { x: ev.clientX, y: ev.clientY, buton: ev.button };
      try { el.setPointerCapture(ev.pointerId); } catch { /* indicator deja ridicat */ }
    });
    const ridica = (ev: PointerEvent) => {
      atingeri.delete(ev.pointerId);
      trag = null;
      if (atingeri.size < 2) doua = null;
      // după o ciupire, degetul rămas continuă tragerea de unde e, fără salt
      if (atingeri.size === 1) { const [p] = [...atingeri.values()]; trag = { x: p.x, y: p.y, buton: 0 }; }
      try { el.releasePointerCapture(ev.pointerId); } catch { /* deja eliberat */ }
    };
    el.addEventListener('pointerup', ridica);
    el.addEventListener('pointercancel', ridica);
    el.addEventListener('pointermove', (ev) => {
      if (!atingeri.has(ev.pointerId)) return;
      atingeri.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.ocupat || this.zbor) return;
      if (atingeri.size >= 2 && doua) {
        const n = stareDoua();
        if (n.d > 0 && doua.d > 0) zoom(doua.d / n.d, n.mx, n.my);
        deplaseaza(doua.mx, doua.my, n.mx, n.my);
        if (this.mod === 'scena') this.s.azimut -= Math.atan2(Math.sin(n.a - doua.a), Math.cos(n.a - doua.a));
        doua = n;
        this.aplica();
        return;
      }
      if (!trag) return;
      const dx = ev.clientX - trag.x, dy = ev.clientY - trag.y;
      const rotire = this.mod === 'scena' && trag.buton === 0 && !ev.shiftKey;
      if (rotire) {
        const k = ev.pointerType === 'touch' ? 1.4 : 1; // pe ecranele mici același gest acoperă mai puțini pixeli
        this.s.azimut -= dx * 0.004 * k;
        this.s.inclinare = THREE.MathUtils.clamp(this.s.inclinare + dy * 0.003 * k, 0.2, 1.05);
      } else {
        deplaseaza(trag.x, trag.y, ev.clientX, ev.clientY);
      }
      trag.x = ev.clientX; trag.y = ev.clientY;
      this.aplica();
    });
    el.addEventListener('wheel', (ev) => {
      if (this.ocupat || this.zbor) return;
      ev.preventDefault();
      zoom(Math.exp(ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0012)), ev.clientX, ev.clientY); // ctrl+rotiță = ciupirea pe trackpad
      this.aplica();
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

export { INCLINARE_HARTA };
