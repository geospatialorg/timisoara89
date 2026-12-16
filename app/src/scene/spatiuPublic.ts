// Masca spațiului public din 1989 (străzi + piețe + zone verzi, fără clădiri și ape), rasterizată la 1 m
// în jurul unei scene. Folosită ca să punem oamenii și vehiculele doar unde puteau sta.
import { incarcaPachet, type Pachet } from '../core/pack';

type Inel = Array<[number, number]>;
let pachete: Promise<{ strazi: Pachet; piete: Pachet; verdeata: Pachet; cladiri: Pachet; ape: Pachet; iconice: Inel[] }> | null = null;
function incarca() {
  pachete ??= Promise.all([
    ...['strazi', 'piete', 'verdeata', 'cladiri', 'ape'].map((n) => incarcaPachet(`data/oras/${n}`)),
    // clădirile iconice au volume proprii (pot ieși puțin din amprenta OSM): le scoatem și pe ele din spațiul public
    fetch('data/iconice_app.json').then((r) => (r.ok ? r.json() : []))
      .then((lista: Array<{ corpuri?: Array<{ inel: number[] }>; turnuri?: Array<{ x: number; z: number; latime: number; adancime: number }> }>) =>
        lista.flatMap((c) => [
          // inelele corpurilor sînt plate: [x0, z0, x1, z1, …] (curțile interioare nu sînt spațiu public oricum)
          ...(c.corpuri ?? []).map((k) => Array.from({ length: k.inel.length / 2 }, (_, i): [number, number] => [k.inel[2 * i], k.inel[2 * i + 1]])),
          // turnurile: un octogon care le cuprinde baza
          ...(c.turnuri ?? []).map((t) => {
            const r = Math.max(t.latime, t.adancime) * 0.56;
            return Array.from({ length: 8 }, (_, i): [number, number] => [t.x + Math.cos(i * Math.PI / 4) * r, t.z + Math.sin(i * Math.PI / 4) * r]);
          }),
        ])).catch(() => [] as Inel[]),
  ]).then(([strazi, piete, verdeata, cladiri, ape, iconice]) => ({ strazi, piete, verdeata, cladiri, ape, iconice } as {
    strazi: Pachet; piete: Pachet; verdeata: Pachet; cladiri: Pachet; ape: Pachet; iconice: Inel[] }));
  return pachete;
}

export class Masca {
  readonly d: Uint8Array;     // 1 = spațiu public liber
  readonly ocupat: Uint8Array; // 1 = ocupat (om / vehicul) sau interzis (spatele cordoanelor)
  constructor(readonly x0: number, readonly z0: number, readonly n: number, d: Uint8Array) {
    this.d = d; this.ocupat = new Uint8Array(n * n);
  }
  private idx(x: number, z: number) {
    const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  liber(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.d[k] === 1; }
  disponibil(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.d[k] === 1 && this.ocupat[k] === 0; }
  ocupa(x: number, z: number) { const k = this.idx(x, z); if (k >= 0) this.ocupat[k] = 1; }
  elibereaza(x: number, z: number) { const k = this.idx(x, z); if (k >= 0) this.ocupat[k] = 0; }
  /** Toate punctele unui disc de rază r (m) sînt spațiu public: o figură nu intră cu umărul în zid. */
  liberDisc(x: number, z: number, r = 0.4) {
    return this.liber(x, z) && this.liber(x + r, z) && this.liber(x - r, z) && this.liber(x, z + r) && this.liber(x, z - r);
  }
  /**
   * Un vehicul (lungime L în direcția rot, lățime W) încape întreg pe spațiul public, fără să atingă
   * zidurile; `liberDeAltii`: nici peste alte figuri sau vehicule.
   */
  incape(x: number, z: number, rot: number, L: number, W: number, liberDeAltii = true) {
    const fx = Math.sin(rot), fz = Math.cos(rot), px = fz, pz = -fx;
    for (let a = -L / 2 - 0.3; a <= L / 2 + 0.3; a += 0.7) for (let b = -W / 2 - 0.3; b <= W / 2 + 0.3; b += 0.7) {
      const qx = x + fx * a + px * b, qz = z + fz * a + pz * b;
      if (liberDeAltii ? !this.disponibil(qx, qz) : !this.liber(qx, qz)) return false;
    }
    return true;
  }
  ocupaDreptunghi(x: number, z: number, rot: number, L: number, W: number) {
    const fx = Math.sin(rot), fz = Math.cos(rot), px = fz, pz = -fx;
    for (let a = -L / 2 - 1; a <= L / 2 + 1; a += 0.5) for (let b = -W / 2 - 1; b <= W / 2 + 1; b += 0.5) this.ocupa(x + fx * a + px * b, z + fz * a + pz * b);
  }
  ocupaDisc(x: number, z: number, r: number) {
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) this.ocupa(x + a, z + b);
  }
  /** cel mai apropiat punct liber (spirală pînă la maxR m) */
  apropie(x: number, z: number, maxR = 120): [number, number] | null {
    if (this.liber(x, z)) return [x, z];
    for (let r = 1; r <= maxR; r++) {
      const pasi = Math.max(8, Math.round(r * 6.3));
      for (let k = 0; k < pasi; k++) {
        const a = (k / pasi) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.liber(px, pz)) return [px, pz];
      }
    }
    return null;
  }
  /** cîți metri liberi în direcția (dx, dz) */
  parcurs(x: number, z: number, dx: number, dz: number, max = 150) {
    let m = 0;
    while (m < max && this.liber(x + dx * (m + 1), z + dz * (m + 1))) m++;
    return m;
  }
  /** rotația (ca la figuri: atan2(dx, dz)) a axei străzii în punct, în sensul cel mai apropiat de `rot` */
  axaRot(x: number, z: number, rot: number) {
    const a = this.axa(x, z), r = Math.atan2(a.ux, a.uz);
    return Math.cos(r - rot) >= 0 ? r : r + Math.PI;
  }
  /** axa străzii în punct: direcția cu cel mai lung parcurs liber (ambele sensuri) */
  axa(x: number, z: number): { ux: number; uz: number; lung: number; lat: number; latPlus: number; latMinus: number } {
    let best = { ux: 1, uz: 0, lung: -1 };
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI, ux = Math.cos(a), uz = Math.sin(a);
      const l = this.parcurs(x, z, ux, uz) + this.parcurs(x, z, -ux, -uz);
      if (l > best.lung) best = { ux, uz, lung: l };
    }
    const latPlus = this.parcurs(x, z, -best.uz, best.ux, 80), latMinus = this.parcurs(x, z, best.uz, -best.ux, 80);
    return { ...best, lat: latPlus + latMinus + 1, latPlus, latMinus };
  }
}

/** Masca într-un pătrat de latură `lat` metri centrat în (cx, cz). */
export async function mascaScena(cx: number, cz: number, lat = 1400): Promise<Masca> {
  const p = await incarca();
  const n = lat, x0 = Math.round(cx - lat / 2), z0 = Math.round(cz - lat / 2);
  const cv = new OffscreenCanvas(n, n);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  const deseneaza = (pk: Pachet, culoare: string, filtru?: (f: number) => boolean, contur = 0) => {
    const fr = pk.t.featInel as Uint32Array, iv = pk.t.inelVert as Uint32Array, xy = pk.t.xy as Float32Array;
    g.fillStyle = culoare;
    for (let f = 0; f < pk.meta.nr; f++) {
      // caseta de încadrare (străzile sînt poligoane mari, unite pe clasă)
      let xmin = Infinity, zmin = Infinity, xmax = -Infinity, zmax = -Infinity;
      for (let i = iv[fr[f]]; i < iv[fr[f + 1]]; i++) {
        const x = xy[i * 2] - x0, z = xy[i * 2 + 1] - z0;
        if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (z < zmin) zmin = z; if (z > zmax) zmax = z;
      }
      if (xmax < 0 || zmax < 0 || xmin > n || zmin > n) continue;
      if (filtru && !filtru(f)) continue;
      g.beginPath();
      for (let r = fr[f]; r < fr[f + 1]; r++) {
        const a = iv[r], b = iv[r + 1];
        g.moveTo(xy[a * 2] - x0, xy[a * 2 + 1] - z0);
        for (let i = a + 1; i < b; i++) g.lineTo(xy[i * 2] - x0, xy[i * 2 + 1] - z0);
        g.closePath();
      }
      g.fill('evenodd');
      if (contur) { g.lineWidth = contur; g.strokeStyle = culoare; g.stroke(); }
    }
  };
  deseneaza(p.strazi, '#fff');
  deseneaza(p.piete, '#fff');
  // parcurile și scuarurile (în Piața Operei, promenada e cartografiată printre zone verzi): oamenii stăteau și acolo
  deseneaza(p.verdeata, '#fff');
  const st = p.cladiri.t.status as Uint8Array;
  // clădirile sigur noi nu ocupă spațiul din 1989; celelalte, cu o margine de ~0,6 m (zidul, trotuarul lipit de el)
  deseneaza(p.cladiri, '#000', (f) => st[f] !== 3, 1.2);
  g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 1.2;
  for (const inel of p.iconice) {
    g.beginPath();
    inel.forEach(([x, z], i) => (i ? g.lineTo(x - x0, z - z0) : g.moveTo(x - x0, z - z0)));
    g.closePath(); g.fill(); g.stroke();
  }
  deseneaza(p.ape, '#000');
  const img = g.getImageData(0, 0, n, n).data;
  const d = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) d[k] = img[k * 4] > 127 ? 1 : 0;
  return new Masca(x0, z0, n, d);
}
