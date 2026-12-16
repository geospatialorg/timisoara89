// Etichetele hărții: denumirile din 1989 (OSM + tabelul de toponimie). HTML peste canvas,
// cu evitarea suprapunerilor pe o grilă de ecran. Clasa: 4 piețe, 3 magistrale, 2 secundare, 1 restul.
import * as THREE from 'three';
import type { Teren } from '../scene/teren';

interface Eticheta { t: string; x: number; z: number; unghi: number; clasa: number; lung: number; redenumita: boolean; azi: string }

export class Etichete {
  private el: HTMLElement;
  private date: Eticheta[] = [];
  private noduri: HTMLDivElement[] = [];
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  vizibile = true;

  constructor(container: HTMLElement, private teren: Teren) { this.el = container; }

  async incarca() {
    const d: Eticheta[] = await fetch('data/oras/etichete.json').then((r) => r.json());
    // prioritate: piețe, apoi străzi mari, apoi lungi
    this.date = d.sort((a, b) => b.clasa - a.clasa || b.lung - a.lung);
    this.noduri = this.date.map((e) => {
      const n = document.createElement('div');
      n.className = 'et' + (e.clasa === 4 ? ' piata' : e.clasa === 3 ? ' mare' : '');
      n.textContent = e.t;
      if (e.redenumita) n.title = `azi: ${e.azi}`;
      n.style.display = 'none';
      this.el.appendChild(n);
      return n;
    });
  }

  actualizeaza(cam: THREE.PerspectiveCamera, metriPePixel: number, mod: 'harta' | 'scena') {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const ocupat = new Set<string>();
    const celula = 26;
    let afisate = 0;
    for (let i = 0; i < this.date.length; i++) {
      const e = this.date[i], n = this.noduri[i];
      let arata = this.vizibile;
      // pragurile de zoom: piețele și magistralele apar primele
      const prag = e.clasa >= 3 ? 14 : e.clasa === 2 ? 6 : 2.6;
      if (mod === 'harta' && metriPePixel > prag) arata = false;
      if (mod === 'scena' && (e.clasa < 2 || (e.x - cam.position.x) ** 2 + (e.z - cam.position.z) ** 2 > 650 ** 2)) arata = false;
      // lungimea străzii trebuie să încapă textul
      if (arata && e.clasa < 4 && e.lung / metriPePixel < e.t.length * 6.5) arata = false;
      if (arata) {
        const y = this.teren.inaltime(e.x, e.z) + 1;
        this.v.set(e.x, y, e.z).project(cam);
        if (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) arata = false;
        else {
          const sx = (this.v.x * 0.5 + 0.5) * W, sy = (-this.v.y * 0.5 + 0.5) * H;
          // celulele ocupate de-a lungul textului
          const ang = e.clasa === 4 ? 0 : this.unghiEcran(e, y, cam);
          const L = e.t.length * 6.5;
          const chei: string[] = [];
          const cos = Math.cos(ang), sin = Math.sin(ang);
          for (let s = -L / 2; s <= L / 2; s += celula * 0.8) {
            chei.push(`${Math.floor((sx + cos * s) / celula)}:${Math.floor((sy + sin * s) / celula)}`);
          }
          if (chei.some((k) => ocupat.has(k))) arata = false;
          else {
            chei.forEach((k) => ocupat.add(k));
            n.style.left = `${sx}px`; n.style.top = `${sy}px`;
            n.style.transform = `translate(-50%, -50%) rotate(${ang}rad)`;
            afisate++;
          }
        }
      }
      const d = arata && afisate < 220 ? '' : 'none';
      if (n.style.display !== d) n.style.display = d;
    }
  }

  private unghiEcran(e: Eticheta, y: number, cam: THREE.PerspectiveCamera) {
    const r = (e.unghi * Math.PI) / 180;
    this.v.set(e.x, y, e.z).project(cam);
    this.v2.set(e.x + Math.cos(r) * 20, y, e.z + Math.sin(r) * 20).project(cam);
    let a = Math.atan2(-(this.v2.y - this.v.y), this.v2.x - this.v.x);
    if (a > Math.PI / 2) a -= Math.PI;
    if (a < -Math.PI / 2) a += Math.PI;
    return a;
  }
}
