// Compunerea unei scene din date (PLAN §5.3): dispozitivele de forțe active la ora evenimentului,
// în jurul locului lui, și mulțimea descrisă de cronologie. Formațiile sînt GENERICE — cordon de-a
// latul străzii, pază în jurul clădirii, coloană pe axa străzii — așezate doar pe spațiul public
// din 1989. Pozițiile individuale sînt deci aproximate; fiecare număr estimat e semnalat în panou.
import type { DateIstorice, Dispozitiv, Eveniment } from '../core/date';
import { TIP_OM, type Om, type Vehicul } from './oameni';
import { mascaScena, type Masca } from './spatiuPublic';
import { GABARIT, type TipVehicul } from './vehicule';
import type { Teren } from './teren';

export const RAZA_COMPUNERE = 600;     // m în jurul evenimentului
const MAX_PE_DISPOZITIV = 300;
/** cîte figuri de demonstranți încap într-o scenă: pe telefoane mai puține, ca să rămînă fluidă */
export const MAX_DEMONSTRANTI = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  && Math.min(screen.width, screen.height) < 820 ? 2500 : 6000;
const MAX_FORTE = 1900;

export interface Compozitie {
  oameni: Om[];
  vehicule: Vehicul[];
  /** vehicule: cîte vehicule documentate au încăput pe spațiul public din jur */
  dispozitive: Array<{ d: Dispozitiv; figuri: number; vehicule: number }>;
  multimi: Array<{ e: Eveniment; figuri: number; relatari: number }>;
  /** victimele scenei, la locul petei lor (aproximativ, dacă locul e aproximativ) */
  victime: Array<Om & { id: string }>;
  /** vehicule pomenite doar în textul momentului (nu în vreun dispozitiv): tip, cîte (estimat = număr nedat), cîte au încăput */
  dinText: Array<{ tip: TipVehicul; n: number; estimat: boolean; puse: number }>;
}

let ultimaMasca: Masca | null = null;
/** treptele din ultima scenă compusă, dacă momentul e pe ele (camera le privește din față) */
let trepteScena: { x: number; z: number; ux: number; uz: number; adancime: number } | null = null;
export const depanare = { masca: () => ultimaMasca };

/** Cadrul camerei pentru o scenă: unde privim, de cît de aproape și din ce parte. */
export interface Cadru { x: number; z: number; dist: number; azimut: number | null; inclinare: number }

/**
 * Camera se apropie cît să cuprindă ce se întîmplă (mulțimea, forțele, victimele din jurul punctului)
 * și stă de partea mulțimii, privind spre locul evenimentului (ex. de pe esplanadă spre treptele Catedralei).
 */
export function cadruScena(e: { x: number | null; z: number | null; tip?: string; descriere?: string }, c: Compozitie): Cadru {
  const ex = e.x ?? 0, ez = e.z ?? 0;
  const aproape = <T extends { x: number; z: number }>(l: T[], r = 260) => l.filter((o) => Math.hypot(o.x - ex, o.z - ez) < r);
  const toti = aproape([...c.oameni, ...c.vehicule, ...c.victime]);
  if (!toti.length) return { x: ex, z: ez, dist: 150, azimut: null, inclinare: 0.5 };
  const centru = (l: Array<{ x: number; z: number }>) => {
    let x = 0, z = 0;
    for (const o of l) { x += o.x; z += o.z; }
    return { x: x / l.length - ex, z: z / l.length - ez, n: l.length };
  };
  // cît de departe: cea mai mare parte a figurilor (nu toate: cordoanele de la capetele străzilor rămîn în afara cadrului)
  const d = toti.map((o) => Math.hypot(o.x - ex, o.z - ez)).sort((a, b) => a - b);
  const r60 = d[Math.floor(d.length * 0.6)];
  const tot = centru(toti);
  let x = ex + tot.x * 0.3, z = ez + tot.z * 0.3;
  // cu victime: ținta cade între locul momentului și locul lor (ex. treptele Catedralei)
  if (c.victime.length) {
    const v = centru(c.victime);
    x = ex + v.x * 0.6 + tot.x * 0.15; z = ez + v.z * 0.6 + tot.z * 0.15;
  }
  const m = ultimaMasca;
  if (m && !m.liber(x, z)) [x, z] = m.apropie(x, z, 60) ?? [ex, ez]; // punctul privit pe stradă, nu pe un acoperiș
  // din ce parte: de partea mulțimii, dacă stă într-o parte a locului; altfel de partea forțelor care o înfruntă
  // (ex. treptele Catedralei: mulțimea e pe trepte, forțele pe esplanadă → camera pe esplanadă, privind spre trepte)
  const dem = aproape(c.oameni.filter((o) => o.tip === 0));
  const forte = aproape(c.oameni.filter((o) => o.tip === 1 || o.tip === 2));
  let azimut: number | null = null;
  for (const g of [dem.length > 20 ? centru(dem) : null, forte.length > 10 ? centru(forte) : null]) {
    if (g && Math.hypot(g.x, g.z) > 15) { azimut = Math.atan2(g.x, g.z); break; } // poziția camerei = țintă + (sin az, cos az)
  }
  let dist = Math.min(Math.max(r60 * 2.2, 150), 240);
  // momentul e despre vehicule (tancuri ieșite în stradă, blindate, coloane): privim spre ele, mai de aproape,
  // altfel un tanc de 9 m se pierde la 240 m printre sute de figuri
  const veh = aproape(c.vehicule);
  // (nu și cînd momentul are victime: atunci privim spre ei și spre mulțimea din jur)
  // momentul e pe treptele Catedralei: privim treptele din față, dinspre esplanadă
  if (trepteScena) {
    const t = trepteScena;
    return { x: t.x + t.ux * (t.adancime + 8), z: t.z + t.uz * (t.adancime + 8), dist: 165, azimut: Math.atan2(t.ux, t.uz), inclinare: 0.55 };
  }
  const despreVehicule = veh.length > 0 && c.victime.length === 0 && (e.tip === 'deplasare_trupe' || /tanc|blindat|\btab|transportor|șenil/i.test(e.descriere ?? ''));
  if (despreVehicule) {
    const g = centru(veh);
    const cx = ex + g.x, cz = ez + g.z;
    const raza = Math.max(...veh.map((v) => Math.hypot(v.x - cx, v.z - cz)));
    x = cx; z = cz;
    dist = Math.min(Math.max(raza * 3 + 60, 95), 170);
    if (m && !m.liber(x, z)) [x, z] = m.apropie(x, z, 30) ?? [x, z];
    // camera de partea pe care e spațiu liber în fața vehiculelor
    if (azimut === null || veh.length >= 2) {
      let best = azimut ?? 0, sc = -1;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, l = m ? m.parcurs(x, z, Math.sin(a), Math.cos(a), 120) : 120;
        const s2 = l - (azimut === null ? 0 : Math.abs(Math.atan2(Math.sin(a - azimut), Math.cos(a - azimut))) * 10);
        if (s2 > sc) { sc = s2; best = a; }
      }
      azimut = best;
    }
    return { x, z, dist, azimut, inclinare: 0.62 };
  }
  // stradă îngustă: privim de-a lungul ei și de mai sus, altfel zidurile ascund tot ce e jos
  const ax = m?.axa(x, z);
  if (ax && ax.lat < 45) {
    const a1 = Math.atan2(ax.ux, ax.uz), a2 = a1 + Math.PI;
    const dev = (a: number) => azimut === null ? 0 : Math.abs(Math.atan2(Math.sin(a - azimut), Math.cos(a - azimut)));
    const lung = (a: number) => m!.parcurs(x, z, Math.sin(a), Math.cos(a), 200);
    const alege = azimut === null ? (lung(a1) >= lung(a2) ? a1 : a2) : (dev(a1) <= dev(a2) ? a1 : a2);
    return { x, z, dist, azimut: alege, inclinare: 0.8 };
  }
  return { x, z, dist, azimut, inclinare: 0.5 };
}

/**
 * Azimutul camerei pentru o apropiere în (x, z): camera stă deasupra spațiului liber (stradă, piață),
 * nu în zidul unei clădiri; dintre direcțiile libere, cea mai apropiată de cea preferată.
 */
/** Cîți metri liberi (stradă, piață) are privirea din (x, z) spre azimut, pînă la `max`. */
export function vedereLibera(x: number, z: number, azimut: number, max = 60): number {
  return ultimaMasca ? ultimaMasca.parcurs(x, z, Math.sin(azimut), Math.cos(azimut), max) : max;
}

export function azimutLiber(x: number, z: number, distOrizontala: number, preferat: number): number {
  const m = ultimaMasca;
  if (!m) return preferat;
  let best = preferat, scor = -Infinity;
  for (let k = 0; k < 32; k++) {
    const a = preferat + (k / 32) * Math.PI * 2;
    const liber = m.parcurs(x, z, Math.sin(a), Math.cos(a), distOrizontala) / distOrizontala;
    const d = Math.abs(Math.atan2(Math.sin(a - preferat), Math.cos(a - preferat)));
    const s = liber * 3 - d * 0.3;
    if (s > scor) { scor = s; best = a; }
  }
  return best;
}

function aleator(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let s = (h >>> 0) % 2147483646 + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function tipForta(d: Dispozitiv) {
  if (d.civil) return TIP_OM.civilSecuritate;
  if (/MI|securitate/i.test(d.structura)) return TIP_OM.interventieMI;
  return TIP_OM.armata;
}

/** orientarea (rot) pentru a privi în direcția (dx, dz); figurile privesc spre +z local */
const rotSpre = (dx: number, dz: number) => Math.atan2(dx, dz);

interface Formatie { cx: number; cz: number; fx: number; fz: number; jumatate: number; cordon: boolean }

export async function compune(e: Eveniment, date: DateIstorice, teren: Teren, victime: Array<{ id: string; x: number; z: number }> = []): Promise<Compozitie> {
  const ex = e.x!, ez = e.z!;
  const masca = await mascaScena(ex, ez, RAZA_COMPUNERE * 2 + 200);
  ultimaMasca = masca;
  const rnd = aleator(e.id);
  const oameni: Om[] = [], vehicule: Vehicul[] = [];
  const formatii: Formatie[] = [];
  const rez: Compozitie = { oameni, vehicule, dispozitive: [], multimi: [], victime: [], dinText: [] };
  const y = (x: number, z: number) => teren.inaltime(x, z);
  /**
   * Regula: nicio figură și niciun vehicul sub o clădire. Vehiculul se pune doar dacă încape întreg pe
   * spațiul public (și nu peste altele); altfel se caută cel mai apropiat loc în care încape (cel mult 40 m),
   * iar dacă nu există, nu se pune deloc.
   */
  const puneVehicul = (t: TipVehicul, x: number, z: number, rot: number) => {
    const [L, W] = GABARIT[t];
    let p: [number, number, number] | null = masca.incape(x, z, rot, L, W) ? [x, z, rot] : null;
    const rotAxa = p ? rot : masca.axaRot(x, z, rot); // pe stradă, vehiculul se poate alinia cu ea
    for (let r = 1; !p && r <= 40; r += r < 15 ? 1 : 2) {
      const pasi = r < 15 ? 16 : 32;
      for (let k = 0; k < pasi && !p; k++) {
        const a = (k / pasi) * Math.PI * 2, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r;
        for (const q of [rot, rotAxa]) if (!p && masca.incape(qx, qz, q, L, W)) p = [qx, qz, q];
      }
    }
    if (!p) return false;
    vehicule.push({ tip: t, x: p[0], z: p[1], y: y(p[0], p[1]), rot: p[2] });
    masca.ocupaDreptunghi(p[0], p[1], p[2], L, W);
    return true;
  };

  // centrul mulțimilor, ca forțele să privească spre ele
  // din 20 decembrie, adunările mari (≥ 10.000) din centru rămîn: Piața Operei a fost ocupată zi și noapte
  // pînă la 22 decembrie, așa că o mulțime raportată rămîne în scenă 36 de ore (altfel: 90 de minute)
  const permanenta = (m: Eveniment) => m.t >= 5 * 1440 && (m.multime ?? 0) >= 10000;
  const multimi = date.evenimente.filter((m) => m.multime && m.x !== null && m.z !== null
    && Math.hypot(m.x - ex, m.z! - ez) < 450 && m.t <= e.t + 30 && m.t >= e.t - (permanenta(m) ? 36 * 60 : 90));
  const iScena = multimi.findIndex((m) => m.id === e.id);
  if (iScena >= 0) multimi.splice(iScena, 1);
  if (e.multime) multimi.unshift(e);
  // mai multe relatări despre aceeași adunare (sub 150 m una de alta) nu se adună: păstrăm cea mai mare
  multimi.sort((a, b) => (b.id === e.id ? 1 : 0) - (a.id === e.id ? 1 : 0) || (b.multime ?? 0) - (a.multime ?? 0));
  const grupuri: Eveniment[][] = [];
  for (const m of multimi) {
    const g = grupuri.find((g) => Math.hypot(g[0].x! - m.x!, g[0].z! - m.z!) < 150);
    if (g) g.push(m); else grupuri.push([m]);
  }
  // grupul scenei rămîne centrat pe locul scenei, cu cel mai mare număr raportat în el
  const reprezentanti = grupuri.map((g) => {
    const max = g.reduce((a, b) => ((b.multime ?? 0) > (a.multime ?? 0) ? b : a));
    return g[0].id === e.id ? { ...g[0], multime: max.multime, multimeEstimata: max.multimeEstimata, nr: max.nr } : max;
  });
  multimi.length = 0; multimi.push(...reprezentanti);
  const relatari = new Map(grupuri.map((g, i) => [reprezentanti[i], g.length]));
  const tinta = multimi.length ? [multimi[0].x!, multimi[0].z!] : [ex, ez];

  // treptele Catedralei (dacă sînt în scenă): rezervate mulțimii; forțele stau pe esplanadă, în fața lor
  const trepte = (date.trepte ?? []).filter((t) => Math.hypot(t.x - ex, t.z - ez) < 300);
  const peTrepte = (fn: (x: number, z: number) => void) => {
    for (const t of trepte) for (let a = 0.5; a < t.adancime; a += 1) for (let b = -t.latime / 2 + 0.5; b < t.latime / 2; b += 1) {
      fn(t.x + t.ux * a - t.uz * b, t.z + t.uz * a + t.ux * b);
    }
  };
  const ocupateDeja: Array<[number, number]> = [];
  const textLoc = `${e.loc} ${e.descriere}`.toLowerCase();
  const pePrag = trepte.find((t) => /trepte/.test(textLoc) || victime.some((v) => Math.hypot(v.x - t.x, v.z - t.z) < 30));
  trepteScena = pePrag ?? null;
  // mulțimile raportate lîngă trepte stau în fața lor (pe trepte și pe esplanadă), nu în jurul punctului zonei
  if (pePrag) for (const m of multimi) {
    if (Math.hypot(m.x! - pePrag.x, m.z! - pePrag.z) < 80) {
      const i = multimi.indexOf(m);
      multimi[i] = { ...m, x: pePrag.x + pePrag.ux * (pePrag.adancime + 10), z: pePrag.z + pePrag.uz * (pePrag.adancime + 10) };
      relatari.set(multimi[i], relatari.get(m) ?? 1);
    }
  }
  peTrepte((x, z) => { if (!masca.disponibil(x, z)) ocupateDeja.push([x, z]); masca.ocupa(x, z); });

  // ------------------------------------------------------------------ forțele
  const active = date.dispozitive.filter((d) => d.t <= e.t + 15 && e.t <= d.tSf && Math.hypot(d.x - ex, d.z - ez) < RAZA_COMPUNERE)
    .sort((a, b) => Math.hypot(a.x - ex, a.z - ez) - Math.hypot(b.x - ex, b.z - ez));
  let totalForte = 0;
  for (const d of active) {
    let p = masca.apropie(d.x, d.z);
    if (!p) continue;
    // un baraj cu vehicule stă de-a latul unei străzi pe care încap: căutăm în jur (≤ 70 m) locul cu strada
    // destul de lată și lungă, cel mai aproape de punctul documentat (nu într-un colț între clădiri)
    if (d.tip === 'baraj' && d.vehicule.length) {
      const nevoie = Math.min(d.vehicule.reduce((a, v) => a + v.n * (GABARIT[v.tip][0] + 0.8), 0), 40);
      let best = p, scor = -Infinity;
      for (let dx = -70; dx <= 70; dx += 5) for (let dz = -70; dz <= 70; dz += 5) {
        const qx = p[0] + dx, qz = p[1] + dz, r = Math.hypot(dx, dz);
        if (r > 70 || !masca.disponibil(qx, qz) || !masca.liberDisc(qx, qz, 3)) continue;
        const a = masca.axa(qx, qz), lat = Math.min(a.latPlus, 30) + Math.min(a.latMinus, 30);
        const sc = Math.min(lat / nevoie, 1) * 100 + Math.min(a.lung, 120) * 0.15 - r * 0.6 - Math.abs(a.latPlus - a.latMinus) * 0.4;
        if (sc > scor) { scor = sc; best = [qx, qz]; }
      }
      p = best;
    }
    const n = Math.min(d.efectiv, MAX_PE_DISPOZITIV, MAX_FORTE - totalForte);
    if (n <= 0) break;
    const tip = tipForta(d);
    const inainte = oameni.length, vehiculeInainte = vehicule.length;
    const adauga = (x: number, z: number, rot: number, mers = 0) => {
      if (!masca.disponibil(x, z) || !masca.liberDisc(x, z)) return false;
      masca.ocupa(x, z);
      oameni.push({ x, z, y: y(x, z), rot, tip, scara: 0.96 + rnd() * 0.08, mers });
      return true;
    };
    const ax = masca.axa(p[0], p[1]);
    // sensul „înainte”: pe axa străzii, spre mulțime (sau spre partea mai lungă a străzii)
    let fx = ax.ux, fz = ax.uz;
    const tx = tinta[0] - p[0], tz = tinta[1] - p[1];
    if (Math.hypot(tx, tz) > 12) { if (tx * fx + tz * fz < 0) { fx = -fx; fz = -fz; } }
    else if (masca.parcurs(p[0], p[1], fx, fz) < masca.parcurs(p[0], p[1], -fx, -fz)) { fx = -fx; fz = -fz; }
    const px = -fz, pz = fx; // perpendiculara (de-a latul străzii)

    switch (d.tip) {
      case 'cordon':
      case 'baraj': {
        const stg = Math.min(ax.latPlus, 30), dr = Math.min(ax.latMinus, 30);
        const latime = stg + dr;
        const peRind = Math.max(4, Math.floor(latime / 1.05));
        // la baraj: vehiculele de-a latul străzii, în față
        let adanc = 0;
        if (d.tip === 'baraj' && d.vehicule.length) {
          const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
          let off = -dr + 1;
          for (const t of vs) {
            const [L, W] = GABARIT[t];
            if (off + L > stg) { off = -dr + 1; adanc += W + 2; }
            const cx = p[0] + px * (off + L / 2) + fx * (3 - adanc), cz = p[1] + pz * (off + L / 2) + fz * (3 - adanc);
            puneVehicul(t, cx, cz, rotSpre(px, pz));
            off += L + 0.8;
          }
          adanc += 1.5; // oamenii stau în spatele ultimului rînd de vehicule
        }
        let pus = 0;
        for (let r = 0; pus < n && r < 6; r++) {
          for (let i = 0; i < peRind && pus < n; i++) {
            const o = -dr + 0.5 + i * 1.05 + (r % 2) * 0.5;
            const x = p[0] + px * o - fx * (r * 1.2 + adanc), z = p[1] + pz * o - fz * (r * 1.2 + adanc);
            if (adauga(x, z, rotSpre(fx, fz) + (rnd() - 0.5) * 0.1)) pus++;
          }
        }
        // rezerva: coloană în spatele cordonului
        for (let i = 0; pus < n && i < 400; i++) {
          const x = p[0] + px * ((i % 4) * 1.1 - 1.6) - fx * (12 + Math.floor(i / 4) * 1.2);
          const z = p[1] + pz * ((i % 4) * 1.1 - 1.6) - fz * (12 + Math.floor(i / 4) * 1.2);
          if (adauga(x, z, rotSpre(fx, fz))) pus++;
        }
        // la cordon: vehiculele (TAB-uri, camioane) în șir pe stradă, în spatele oamenilor
        if (d.tip === 'cordon' && d.vehicule.length) {
          const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
          let inapoi = 10 + Math.ceil(pus / Math.max(peRind, 1)) * 1.2;
          vs.forEach((t, i) => {
            const lateral = (i % 2 ? 1 : -1) * Math.min(GABARIT[t][1] * 0.8, Math.max(stg, dr) - 2);
            puneVehicul(t, p[0] + px * lateral - fx * inapoi, p[1] + pz * lateral - fz * inapoi, rotSpre(fx, fz));
            if (i % 2) inapoi += GABARIT[t][0] + 3;
          });
        }
        formatii.push({ cx: p[0], cz: p[1], fx, fz, jumatate: Math.max(stg, dr) + 4, cordon: true });
        break;
      }
      case 'pază obiectiv': {
        // pe marginea spațiului public, lipiți de clădire, cu spatele la ea
        const R = Math.min(Math.max(d.raza ?? 40, 25), 70);
        let pus = 0;
        for (let k = 0; k < 4000 && pus < n; k++) {
          const a = rnd() * Math.PI * 2, r = R * (0.3 + 0.7 * Math.sqrt(rnd()));
          const x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r;
          if (!masca.liber(x, z)) continue;
          // direcția spre cel mai apropiat zid (în 3 m)
          let zid: [number, number] | null = null;
          for (let q = 0; q < 8 && !zid; q++) {
            const b = (q / 8) * Math.PI * 2;
            if (!masca.liber(x + Math.cos(b) * 2.5, z + Math.sin(b) * 2.5)) zid = [Math.cos(b), Math.sin(b)];
          }
          if (!zid) continue;
          if (oameni.slice(inainte).some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 2.2 ** 2)) continue;
          if (adauga(x, z, rotSpre(-zid[0], -zid[1]))) pus++;
        }
        const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
        vs.forEach((t, i) => {
          const o = (i - (vs.length - 1) / 2) * (GABARIT[t][1] + 1.5);
          const x = p[0] + px * o + fx * 6, z = p[1] + pz * o + fz * 6;
          puneVehicul(t, x, z, rotSpre(fx, fz));
        });
        break;
      }
      case 'coloană': {
        // vehiculele în șir pe axa străzii, oamenii în trei șiruri alături / în spate
        const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
        let off = 0;
        for (const t of vs) {
          const x = p[0] - fx * off, z = p[1] - fz * off;
          puneVehicul(t, x, z, rotSpre(fx, fz));
          off += GABARIT[t][0] + 6;
        }
        let pus = 0;
        for (let i = 0; pus < n && i < n * 3; i++) {
          const rand = Math.floor(i / 3), col = (i % 3) - 1;
          const lateral = vs.length ? 3.2 + col * 1.0 : col * 1.0;
          const x = p[0] + px * lateral - fx * (rand * 1.3), z = p[1] + pz * lateral - fz * (rand * 1.3);
          if (adauga(x, z, rotSpre(fx, fz), 1)) pus++;
        }
        break;
      }
      case 'tun de apă': {
        const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
        vs.forEach((t, i) => {
          const x = p[0] + px * (i - (vs.length - 1) / 2) * 4, z = p[1] + pz * (i - (vs.length - 1) / 2) * 4;
          puneVehicul(t, x, z, rotSpre(fx, fz));
        });
        let pus = 0;
        for (let k = 0; k < 200 && pus < n; k++) {
          const x = p[0] + px * (rnd() - 0.5) * 12 + fx * (5 + rnd() * 2), z = p[1] + pz * (rnd() - 0.5) * 12 + fz * (5 + rnd() * 2);
          if (adauga(x, z, rotSpre(fx, fz))) pus++;
        }
        break;
      }
      default: {
        // patrule (și cîini): grupuri de cel mult 10, în doi, pe axa străzii
        let pus = 0, grup = 0;
        while (pus < n && grup < 30) {
          const sens = grup % 2 ? -1 : 1, dep = Math.ceil(grup / 2) * 35 * sens;
          const gx = p[0] + ax.ux * dep, gz = p[1] + ax.uz * dep;
          for (let i = 0; i < 10 && pus < n; i++) {
            const x = gx + px * ((i % 2) - 0.5) * 1.1 - fx * Math.floor(i / 2) * 1.3, z = gz + pz * ((i % 2) - 0.5) * 1.1 - fz * Math.floor(i / 2) * 1.3;
            if (adauga(x, z, rotSpre(fx, fz), 1)) pus++;
          }
          grup++;
        }
        const vs = d.vehicule.flatMap((v) => Array(v.n).fill(v.tip) as TipVehicul[]);
        vs.forEach((t, i) => {
          const x = p[0] + px * (ax.latPlus - 1.5) + fx * (8 + i * (GABARIT[t][0] + 2)), z = p[1] + pz * (ax.latPlus - 1.5) + fz * (8 + i * (GABARIT[t][0] + 2));
          puneVehicul(t, x, z, rotSpre(fx, fz));
        });
      }
    }
    const figuri = oameni.length - inainte;
    totalForte += figuri;
    rez.dispozitive.push({ d, figuri, vehicule: vehicule.length - vehiculeInainte });
  }

  // vehiculele pe care le pomenește momentul (ex. „tancuri urmăresc oamenii”), dacă niciun dispozitiv activ nu le aduce
  const textMoment = `${e.descriere} ${e.citat} ${e.actori}`.toLowerCase();
  const NUMERE: Record<string, number> = { un: 1, o: 1, două: 2, doua: 2, doi: 2, trei: 3, patru: 4, cinci: 5, șase: 6, sase: 6, șapte: 7, opt: 8, nouă: 9, zece: 10 };
  for (const [tip, re] of [['tanc', /(\d+|\p{L}+)?\s*(?<!\p{L})(tanc(uri|ul|ului)?)(?!\p{L})/u], ['tab', /(\d+|\p{L}+)?\s*(?<!\p{L})(tab-?(uri|ul)?|transportoare? (blindat|amfibi)\p{L}*|blindatele)(?!\p{L})/u]] as const) {
    const m = re.exec(textMoment);
    if (!m || vehicule.some((v) => v.tip === tip)) continue;
    const nr = m[1] ? (/^\d+$/.test(m[1]) ? +m[1] : NUMERE[m[1]]) : undefined;
    const plural = /uri|ele|e$|oare/.test(m[2]);
    const n = Math.min(nr ?? (plural ? 3 : 1), 12), estimat = nr === undefined;
    const p0 = masca.apropie(ex, ez) ?? [ex, ez];
    let puse = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(), r = 12 + rnd() * 30;
      const x = p0[0] + Math.cos(a) * r, z = p0[1] + Math.sin(a) * r;
      const ax = masca.axa(x, z);
      if (puneVehicul(tip, x, z, rotSpre(ax.ux, ax.uz) + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.6)) puse++;
    }
    rez.dinText.push({ tip, n, estimat, puse });
  }

  // treptele se eliberează pentru victime și mulțime (cu excepția a ce era deja ocupat)
  peTrepte((x, z) => masca.elibereaza(x, z));
  for (const [x, z] of ocupateDeja) masca.ocupa(x, z);

  // victimele: la locul petei (sau cel mai aproape, pe spațiul public), privind spre cea mai apropiată formație
  const fortele0 = oameni.slice();
  for (const v of victime) {
    const bun = (x: number, z: number) => masca.disponibil(x, z) && masca.liberDisc(x, z);
    let p: [number, number] | null = bun(v.x, v.z) ? [v.x, v.z] : null;
    for (let r = 1; !p && r <= 25; r++) for (let k = 0; k < 12 && !p; k++) {
      const x = v.x + Math.cos(k * 0.5236) * r, z = v.z + Math.sin(k * 0.5236) * r;
      if (bun(x, z)) p = [x, z];
    }
    p ??= masca.apropie(v.x, v.z, 80) ?? [v.x, v.z]; // chiar și aglomerat, pe spațiul public, nu într-o clădire
    let tx = ex - p[0], tz = ez - p[1], best = Infinity;
    for (let j = 0; j < fortele0.length; j += 5) {
      const dd = (fortele0[j].x - p[0]) ** 2 + (fortele0[j].z - p[1]) ** 2;
      if (dd < best) { best = dd; tx = fortele0[j].x - p[0]; tz = fortele0[j].z - p[1]; }
    }
    masca.ocupaDisc(p[0], p[1], 1);
    rez.victime.push({ id: v.id, x: p[0], z: p[1], y: y(p[0], p[1]), rot: rotSpre(tx, tz), tip: TIP_OM.demonstrant, scara: 1 });
  }

  // zona din fața forțelor (6 m) și spatele cordoanelor rămîn libere de demonstranți
  for (const o of oameni) masca.ocupaDisc(o.x, o.z, 3);
  for (const f of formatii) {
    for (let a = -f.jumatate; a <= f.jumatate; a += 1) for (let b = 0; b <= 120; b += 1) {
      masca.ocupa(f.cx + -f.fz * a - f.fx * b, f.cz + f.fx * a - f.fz * b);
    }
  }

  // ------------------------------------------------------------------ mulțimile
  let buget = MAX_DEMONSTRANTI;
  const demonstrant = (x: number, z: number, tx: number, tz: number) => {
    masca.ocupa(x, z);
    oameni.push({ x, z, y: y(x, z), rot: rotSpre(tx, tz) + (rnd() - 0.5) * 0.9, tip: TIP_OM.demonstrant, scara: 0.9 + rnd() * 0.16, mers: 0 });
    buget--;
  };
  const spreForte = (x: number, z: number): [number, number] => {
    let tx = ex - x, tz = ez - z, best = Infinity;
    for (let j = 0; j < fortele0.length; j += 5) {
      const dd = (fortele0[j].x - x) ** 2 + (fortele0[j].z - z) ** 2;
      if (dd < best) { best = dd; tx = fortele0[j].x - x; tz = fortele0[j].z - z; }
    }
    return [tx, tz];
  };
  // cei uciși au căzut în mijlocul celorlalți: în jurul fiecărei victime, oamenii care erau acolo
  const inMultime = !!e.multime || ['deschiderea_focului', 'confruntare', 'adunare', 'marș'].includes(e.tip);
  if (inMultime) for (const v of rez.victime) {
    let pus = 0;
    for (let k = 0; k < 400 && pus < 18 && buget > 0; k++) {
      const a = rnd() * Math.PI * 2, r = 2.5 + rnd() * 10;
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      if (!masca.disponibil(x, z) || !masca.liberDisc(x, z)) continue;
      const [tx, tz] = spreForte(x, z);
      demonstrant(x, z, tx, tz); pus++;
    }
  }
  // pe trepte: mulțimea (tinerii cu lumînări de pe treptele Catedralei), cînd momentul e acolo
  const textScena = `${e.loc} ${e.descriere}`.toLowerCase();
  if (trepte.length && (/trepte|catedral/.test(textScena)) && (e.multime || inMultime)) {
    let pus = 0;
    const tinta = Math.min(160, Math.round((e.multime ?? 300) * 0.45));
    for (let k = 0; k < 3000 && pus < tinta && buget > 0; k++) {
      const t = trepte[Math.floor(rnd() * trepte.length)];
      const a = 0.5 + rnd() * (t.adancime - 1), b = (rnd() - 0.5) * (t.latime - 1);
      const x = t.x + t.ux * a - t.uz * b, z = t.z + t.uz * a + t.ux * b;
      if (!masca.disponibil(x, z) || !masca.liberDisc(x, z, 0.35)) continue;
      demonstrant(x, z, t.ux, t.uz); pus++; // cu fața spre esplanadă (spre forțe)
    }
  }
  for (const m of multimi) {
    const p = masca.apropie(m.x!, m.z!);
    if (!p || buget <= 0) continue;
    const n = Math.min(m.multime!, buget);
    // raza: ~2,5 m² de om (cu marginile rarefiate), în limitele zonei documentate
    const R = Math.min(Math.max(Math.sqrt((n * 2.5) / Math.PI) * 1.5, 20), Math.max(m.raza ?? 0, 120), 320);
    const fortele = oameni.filter((o) => o.tip !== TIP_OM.demonstrant);
    let pus = 0;
    for (let k = 0; k < n * 40 && pus < n; k++) {
      const a = rnd() * Math.PI * 2, r = R * Math.sqrt(rnd());
      const x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r;
      if (!masca.disponibil(x, z) || !masca.liberDisc(x, z)) continue;
      if (rnd() > Math.exp(-((r / R) ** 2) * 1.2)) continue; // mai dens spre centru
      // privesc spre cea mai apropiată formație, dacă e aproape; altfel spre centrul adunării
      let tx = p[0] - x, tz = p[1] - z, best = 150 ** 2;
      for (let j = 0; j < fortele.length; j += 7) {
        const dd = (fortele[j].x - x) ** 2 + (fortele[j].z - z) ** 2;
        if (dd < best) { best = dd; tx = fortele[j].x - x; tz = fortele[j].z - z; }
      }
      if (tx * tx + tz * tz < 4) { tx = rnd() - 0.5; tz = rnd() - 0.5; }
      masca.ocupa(x, z);
      oameni.push({ x, z, y: y(x, z), rot: rotSpre(tx, tz) + (rnd() - 0.5) * 1.2, tip: TIP_OM.demonstrant, scara: 0.9 + rnd() * 0.16, mers: rnd() < 0.12 ? 1 : 0 });
      pus++;
    }
    buget -= pus;
    rez.multimi.push({ e: m, figuri: pus, relatari: relatari.get(m) ?? 1 });
  }

  // securiștii în civil din dispozitive (deja puși ca grup) se amestecă în mulțime, dacă există una
  const civili = oameni.filter((o) => o.tip === TIP_OM.civilSecuritate);
  const dem = oameni.filter((o) => o.tip === TIP_OM.demonstrant);
  if (dem.length > 50) civili.forEach((o) => {
    const t = dem[Math.floor(rnd() * dem.length)];
    const x = t.x + (rnd() - 0.5) * 1.5, z = t.z + (rnd() - 0.5) * 1.5;
    [o.x, o.z] = masca.liberDisc(x, z) ? [x, z] : [t.x, t.z];
    o.y = y(o.x, o.z); o.rot = t.rot;
  });

  // plasa de siguranță a regulii: ce a rămas totuși pe o clădire (sau pe apă) iese din scenă
  const peSpatiuPublic = (o: { x: number; z: number }) => masca.liber(o.x, o.z);
  const scosi = oameni.length - oameni.filter(peSpatiuPublic).length;
  if (scosi) {
    const ramasi = oameni.filter(peSpatiuPublic);
    oameni.length = 0; oameni.push(...ramasi);
  }
  return rez;
}

export type { Masca };
