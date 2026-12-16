// Regia (PLAN §1.1, §7): timpul curge pe hartă; la momentele-cheie pata se întinde,
// camera zboară și se înclină, clădirile se ridică, numele victimelor apar efemer.
import * as THREE from 'three';
import { Camera, INCLINARE_HARTA, type StareCamera } from './camera';
import { cuVictime, zi_sau_noapte, type DateIstorice, type Eveniment, type Victima } from './date';
import { Pete, TIP_PATA } from '../map/pete';
import { uniformeCladiri, type Cladiri } from '../scene/cladiri';
import { uniformeComune } from '../render/glsl';
import { Interfata, T_MIN, pauza, stareRedare } from '../ui/interfata';
import type { Cadru } from '../scene/reconstituire';
import type { Teren } from '../scene/teren';

const RAZA_SCENA = 1200;
const HIRTIE = new THREE.Color('#e9e5dc');
const NOAPTE = new THREE.Color('#2b2a27');

/** Număr pseudo-aleator determinist din id (același loc la fiecare rulare; PLAN §6). */
function seed(id: string) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

interface Punct { tip: 'eveniment' | 'victima'; i: number; t: number; x: number; z: number; ev?: Eveniment; vi?: Victima }

export class Regie {
  t = T_MIN;
  redare = false;
  viteza = 600;              // minute simulate pe minut real
  comemorativ = false;
  miscareRedusa = false;
  readonly pete: Pete;
  private puncte: Punct[] = [];
  private inScena = false;
  private secventa = false;
  private stareHarta: StareCamera | null = null;
  private noapteCurenta = 0;
  private ceataCurenta = 0;
  private ridicareTinta = 0;
  /** compune oamenii și vehiculele pentru o scenă (null în ?demo) */
  compune: ((e: Eveniment, victime: Array<{ id: string; x: number; z: number }>) => Promise<Cadru | void>) | null = null;
  goleste: (() => void) | null = null;
  /** momentul victimei: figura ei încetează să tremure și se estompează (null în ?demo) */
  stinge: ((id: string, ceas: number) => boolean) | null = null;
  pozitieVictima: ((id: string) => { x: number; z: number } | undefined) | null = null;
  azimutLiber: ((x: number, z: number, d: number, preferat: number) => number) | null = null;
  vedereLibera: ((x: number, z: number, azimut: number, max?: number) => number) | null = null;
  /** sunetul scenei (null în ?demo): intră odată cu zborul, iese la „Înapoi”, se înăbușă în momentul victimei */
  sunetIntra: (() => void) | null = null;
  sunetIese: (() => void) | null = null;
  sunetLiniste: ((l: boolean) => void) | null = null;
  sunetPauza: ((p: boolean) => void) | null = null;
  /** ceasul scenei (secunde): curge mai încet în momentul victimei — tot ce se mișcă (hașuri, legănări, pete) îl folosește */
  ceas = 0;
  private incetinire = 1;
  private incetinireTinta = 1;
  private generatie = 0;      // crește la „Înapoi”: secvența de momente în curs se oprește
  /** pauza unei scene în curs: ceasul scenei, zborurile și așteptările stau pe loc */
  private pauzat = false;
  /**
   * Mai multe momente-cheie pot cădea în același minut (C094 și C120 la 19:30; C086, C087, C090 la 19:00).
   * Cînd o scenă întrerupe redarea, minutul ei rămîne „în curs”: după scenă se redau și celelalte puncte ale lui.
   */
  private minutInCurs: number | null = null;
  private redate = new Set<Punct>();
  /** decedații scenei deschise (amînați în contor pînă la momentul fiecăruia) */
  private victimeScena: string[] = [];

  private decedatiScena(e: Eveniment): string[] {
    return e.victime.filter((id) => this.date.victime.find((v) => v.id === id)?.statut.startsWith('decedat'));
  }

  /**
   * Înainte ca ceasul să ajungă la minutul T: decedații tuturor scenelor încă neredate din T (de la `p` încolo) se amînă,
   * ca să nu intre în contor odată cu ceasul și să fie apoi scoși de propria scenă (contorul ar scădea).
   */
  private amanaMinutul(T: number, toate = false) {
    // în redare se deschid doar momentele-cheie; „Următorul” trece și prin cele cu victime (ex. C088 la 19:00)
    const ids: string[] = [];
    for (const q of this.puncte) if (q.t === T && q.ev && (toate || q.ev.importanta === 1) && !this.redate.has(q)) ids.push(...this.decedatiScena(q.ev));
    this.ui.amana(ids);
  }

  constructor(private date: DateIstorice, private camera: Camera, private teren: Teren,
              private cladiri: Cladiri, private ui: Interfata, private materialeNoapte: THREE.ShaderMaterial[]) {
    const pete: ConstructorParameters<typeof Pete>[0] = [];
    for (const e of date.evenimente) {
      if (e.x === null || e.z === null) continue;
      const nv = e.victime.length;
      if (e.importanta > 1 && nv === 0) continue; // pete doar la momentele-cheie și la cele cu victime
      this.puncte.push({ tip: 'eveniment', i: pete.length, t: e.t, x: e.x, z: e.z, ev: e });
      const y = teren.inaltime(e.x, e.z) + 0.4, seed = pete.length * 0.37 % 1;
      if (cuVictime(e)) pete.push({ x: e.x, y, z: e.z, raza: 14 * (1 + Math.log2(1 + nv)), minPx: 9 + 3 * Math.log2(1 + nv), tip: TIP_PATA.eveniment, seed });
      else pete.push({ x: e.x, y, z: e.z, raza: 10, minPx: 11, tip: TIP_PATA.reper, seed }); // fără victime: doar un reper
    }
    for (const v of date.victime) {
      if (v.x === null || v.z === null || v.t === null) continue;
      if (!v.statut.startsWith('decedat') && !v.statut.startsWith('rănit')) continue;
      if (v.spital) continue; // în scene și pe hartă: doar cei uciși în stradă
      let x = v.x, z = v.z;
      if (v.precizie !== 'exact' && !v.plasat) {
        // loc aproximativ: punct determinist în cercul de incertitudine
        const r = seed(v.id), R = Math.min(v.raza ?? 60, 250) * Math.sqrt(r()), a = r() * Math.PI * 2;
        x += Math.cos(a) * R; z += Math.sin(a) * R;
      }
      const decedat = v.statut.startsWith('decedat');
      this.puncte.push({ tip: 'victima', i: pete.length, t: v.t, x, z, vi: v });
      pete.push({ x, y: teren.inaltime(x, z) + 0.5, z, raza: decedat ? 3.2 : 2, minPx: decedat ? 3.2 : 2.2, tip: decedat ? TIP_PATA.decedat : TIP_PATA.ranit, seed: (pete.length * 0.618) % 1 });
    }
    this.pete = new Pete(pete);
    this.puncte.sort((a, b) => a.t - b.t);
    this.seteazaTimp(this.t);
  }

  /** Ce face butonul ▶/❚❚: într-o scenă o pune pe pauză sau o reia; altfel pornește sau oprește redarea. */
  get ruleaza() { return this.secventa ? !this.pauzat : this.redare; }

  comuta() {
    if (this.secventa) this.seteazaPauza(!this.pauzat);
    else this.redare = !this.redare;
    this.ui.seteazaButon(this.ruleaza);
  }

  seteazaRedare(p: boolean) { this.redare = p; this.ui.seteazaButon(this.ruleaza); }

  private seteazaPauza(p: boolean) {
    this.pauzat = p;
    stareRedare.pauzat = p;
    this.camera.pauzat = p;
    this.sunetPauza?.(p);
  }

  private seteazaSecventa(s: boolean) {
    this.secventa = s;
    if (!s) this.seteazaPauza(false);
    this.ui.seteazaButon(this.ruleaza);
  }

  seteazaTimp(t: number) {
    this.t = t;
    if (t !== this.minutInCurs) { this.minutInCurs = null; this.redate.clear(); this.ui.elibereazaTot(); } // mutare pe bară
    for (const p of this.puncte) this.pete.seteaza(p.i, p.t <= t ? 'demult' : 'ascuns', this.ceas);
    this.ui.seteazaTimp(t);
  }

  /** Apelat la fiecare cadru. */
  actualizeaza(dt: number, acum: number) {
    this.incetinire += (this.incetinireTinta - this.incetinire) * Math.min(dt * 1.2, 1);
    if (this.pauzat) dt = 0; // totul stă: hașurile, petele, ceasul, ridicarea clădirilor
    this.ceas += dt * this.incetinire;
    const sec = this.ceas;
    void acum;
    this.pete.uniforme.uAcum.value = sec;
    this.pete.uniforme.uMpp.value = this.camera.metriPePixel();
    uniformeComune.uTimp.value = sec;

    if (this.redare && !this.secventa) {
      const t0 = this.t;
      const t1 = Math.min(t0 + (dt * this.viteza) / 60, 11 * 1440);
      for (const p of this.puncte) {
        const dinMinutulInCurs = p.t === t0 && t0 === this.minutInCurs;
        if (!(dinMinutulInCurs || (p.t > t0 && p.t <= t1)) || this.redate.has(p)) continue;
        this.redate.add(p);
        this.pete.seteaza(p.i, 'acum', sec);
        if (p.ev && p.ev.importanta === 1 && !this.comemorativ) {
          this.redate.delete(p); this.amanaMinutul(p.t); this.redate.add(p);
          this.t = p.t; this.ui.seteazaTimp(p.t);
          this.minutInCurs = p.t;
          void this.scena(p.ev, true);
          return;
        }
        if (p.vi?.nume && this.comemorativ) void this.ui.numeEfemer(p.vi, this.miscareRedusa);
        if (p.ev) this.ui.elibereaza(...this.decedatiScena(p.ev)); // moment trecut fără scenă: ai lui intră în contor acum
      }
      this.t = t1;
      this.ui.seteazaTimp(t1);
      this.minutInCurs = null; this.redate.clear(); this.ui.elibereazaTot();
      if (t1 >= 11 * 1440) this.seteazaRedare(false);
    }

    // noaptea și ceața doar în scenă; harta rămîne un document pe hîrtie
    const noapte = this.inScena ? zi_sau_noapte(this.t) * 0.72 : 0;
    this.noapteCurenta += (noapte - this.noapteCurenta) * Math.min(dt * 1.5, 1);
    const ceata = this.inScena ? 1 / 1500 : 0;
    this.ceataCurenta += (ceata - this.ceataCurenta) * Math.min(dt * 1.5, 1);
    uniformeComune.uCeataDensitate.value = this.ceataCurenta;
    const us = this.pete.uniforme.uScena;
    us.value += ((this.inScena ? 1 : 0) - us.value) * Math.min(dt * 2, 1);
    (uniformeComune.uCeataCuloare.value as THREE.Color).copy(HIRTIE).lerp(NOAPTE, this.noapteCurenta);
    uniformeCladiri.uNoapte.value = this.noapteCurenta;
    for (const m of this.materialeNoapte) if (m.uniforms.uNoapte) m.uniforms.uNoapte.value = this.noapteCurenta;
    const r = uniformeCladiri.uRidicare;
    const pas = dt / (this.miscareRedusa ? 0.4 : 2.2);
    r.value = this.ridicareTinta > r.value ? Math.min(r.value + pas, this.ridicareTinta) : Math.max(r.value - pas * 1.6, this.ridicareTinta);
    if (this.inScena && !this.secventa && !this.camera.inZbor && !this.miscareRedusa && this.redare) this.camera.s.azimut += dt * 0.015, this.camera.aplica();
  }

  culoareFundal(): THREE.Color { return (uniformeComune.uCeataCuloare.value as THREE.Color); }

  /** Click pe hartă: cea mai apropiată pată vizibilă, sub ~14 px. */
  alege(px: number, py: number, w: number, h: number, raza = 14): Punct | null {
    let best: Punct | null = null, bd = raza * raza;
    const v = new THREE.Vector3();
    const acum = this.ceas;
    for (const p of this.puncte) {
      if (this.pete.stare(p.i, acum) === 'ascuns') continue;
      v.set(p.x, this.teren.inaltime(p.x, p.z), p.z).project(this.camera.cam);
      const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
      const d = (sx - px) ** 2 + (sy - py) ** 2;
      const prioritate = p.tip === 'eveniment' ? 0.6 : 1;
      if (d * prioritate < bd) { bd = d * prioritate; best = p; }
    }
    return best;
  }

  /** Zborul în scena 3D a unui eveniment. `auto`: se întoarce singur pe hartă și continuă. */
  async scena(e: Eveniment, auto: boolean, directa = false) {
    if (e.x === null || e.z === null || this.secventa) return;
    if (this.comemorativ) return this.momentComemorativ(e);
    this.seteazaSecventa(true);
    const g0 = this.generatie;
    this.ui.momentScena = e;
    this.ui.sfarsitScena(false);
    this.camera.ocupat = true;
    this.ui.arataEveniment(e);
    if (!this.inScena) this.stareHarta = { ...this.camera.s };
    // pata se întinde (la trecerea directă dintr-o scenă în alta nu se vede: plecăm imediat)
    if (!directa) await pauza(this.miscareRedusa ? 200 : 1700);
    if (g0 !== this.generatie) return;
    const y = this.teren.inaltime(e.x, e.z);
    this.cladiri.ridicaZiduri(e.x, e.z, RAZA_SCENA);
    const victime = e.victime.map((id) => this.date.victime.find((v) => v.id === id)).filter((v): v is Victima => !!v && v.statut.startsWith('decedat'));
    // petele lor apar abia în momentul fiecăreia
    for (const v of victime) { const q = this.puncte.find((q) => q.vi === v); if (q) this.pete.seteaza(q.i, 'ascuns', this.ceas); }
    this.victimeScena = victime.map((v) => v.id);
    this.ui.amana(this.victimeScena); // în contor intră abia în momentul lor (doar cei încă nenumărați)
    let cadru: Cadru | void = undefined;
    if (this.compune) {
      cadru = await this.compune(e, victime.map((v) => {
        const p = this.puncte.find((q) => q.vi === v)!;
        return { id: v.id, x: p?.x ?? v.x!, z: p?.z ?? v.z! };
      }));
    }
    uniformeCladiri.uFocus.value.set(e.x, e.z);
    if (this.inScena) this.ridicareTinta = 1;
    // aproape de ce se întîmplă, de partea mulțimii, cu vederea liberă (nu printr-un zid)
    const INCL = cadru ? cadru.inclinare : 0.5;
    const tx = cadru ? cadru.x : e.x, tz = cadru ? cadru.z : e.z, dist = (cadru ? cadru.dist : 260) * this.camera.factorDistanta();
    // partea mulțimii/forțelor e spațiu public prin construcție; altfel căutăm o direcție fără ziduri
    // (dacă totuși un zid e chiar în fața privirii, căutăm cea mai apropiată direcție liberă)
    const preferat = cadru?.azimut ?? (this.camera.s.azimut || -0.35);
    const liber = cadru?.azimut != null && (this.vedereLibera?.(tx, tz, preferat, 60) ?? 60) >= 25;
    const azimut = liber ? preferat : this.azimutLiber?.(tx, tz, Math.min(dist * Math.cos(INCL), 140), preferat) ?? preferat;
    // dintr-o scenă în alta: zbor direct, cu o boltă pe măsura drumului (nu prin harta generală)
    const drum = Math.hypot(tx - this.camera.s.x, tz - this.camera.s.z);
    const zbor = directa
      ? this.camera.zboara({ x: tx, z: tz, y, dist, inclinare: INCL, azimut }, this.miscareRedusa ? 0.01 : Math.min(2.6 + drum / 700, 5), false,
        Math.min(drum / Math.max(dist, 150) * 0.35, 2.5))
      : this.camera.zboara({ x: tx, z: tz, y, dist, inclinare: INCL, azimut }, this.miscareRedusa ? 0.01 : 4.2, true);
    this.camera.mod = 'scena';
    this.sunetIntra?.();
    if (!directa) void pauza(this.miscareRedusa ? 0 : 2300).then(() => { if (g0 === this.generatie) { this.ridicareTinta = 1; this.inScena = true; } });
    await zbor;
    if (g0 !== this.generatie) return; // un salt sau „Înapoi” a preluat în timpul zborului
    this.ui.modScena(true);
    // momentul fiecărei victime, în ordinea orei
    this.camera.ocupat = false;
    if (victime.length) {
      const vedere = { ...this.camera.s };
      victime.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
      const g = this.generatie;
      for (const v of victime.slice(0, 12)) {
        if (g !== this.generatie) break;
        await this.momentVictima(v, g);
      }
      if (g === this.generatie && !this.miscareRedusa) await this.camera.zboara(vedere, 2.6, false);
    } else await pauza(auto ? 6000 : 0);
    if (g0 !== this.generatie) return; // „Înapoi” a preluat între timp
    this.ui.elibereaza(...this.victimeScena); this.victimeScena = [];
    this.seteazaSecventa(false);
    if (auto && this.redare) await this.inapoi();
    else this.ui.sfarsitScena(true); // animațiile s-au terminat: utilizatorul poate trece mai departe
  }

  /**
   * PLAN §7.2: o scurtă apropiere, cu timpul încetinit; nimic spectaculos.
   * Pata se întinde la locul ei, figura încetează să tremure și se estompează, numele apare discret.
   */
  private async momentVictima(v: Victima, g: number) {
    const p = this.puncte.find((q) => q.vi === v);
    this.sunetLiniste?.(true); // focurile tac, restul se înăbușă
    // ceasul de pe ecran avansează pînă la ora ei; petele dintre timp apar
    if (v.t !== null && v.t > this.t) this.avanseaza(v.t);
    if (p && !this.miscareRedusa) {
      this.camera.ocupat = true;
      this.incetinireTinta = 0.22;
      const y = this.teren.inaltime(p.x, p.z);
      const fig = this.pozitieVictima?.(v.id) ?? { x: p.x, z: p.z };
      const azimut = this.azimutLiber?.(fig.x, fig.z, 34, this.camera.s.azimut) ?? this.camera.s.azimut;
      await this.camera.zboara({ x: fig.x, z: fig.z, y: y + 1, dist: 36, inclinare: 0.36, azimut }, 2.4, false);
    }
    if (g !== this.generatie) return;
    if (p) this.pete.seteaza(p.i, 'acum', this.ceas);
    this.stinge?.(v.id, this.ceas);
    this.ui.elibereaza(v.id);
    if (!this.miscareRedusa) await pauza(1200); // întîi liniștea, apoi numele
    await this.ui.numeEfemer(v, this.miscareRedusa);
    if (g !== this.generatie) return; // între timp s-a trecut la altă scenă
    this.incetinireTinta = 1;
    this.sunetLiniste?.(false);
    this.camera.ocupat = false;
  }

  /** Avansează ceasul istoric fără salt vizual: petele dintre timp se întind. */
  private avanseaza(t1: number) {
    for (const p of this.puncte) if (p.t > this.t && p.t <= t1 && p.tip === 'eveniment') this.pete.seteaza(p.i, 'acum', this.ceas);
    this.t = t1;
    this.ui.seteazaTimp(t1);
  }

  /** Închide scena curentă pe loc (pentru trecerea directă în alta): secvența ei se oprește, oamenii dispar. */
  private parasesteScena() {
    this.generatie++;
    this.incetinireTinta = 1;
    this.seteazaSecventa(false); // scoate și pauza
    this.sunetLiniste?.(false);
    this.sunetIese?.();
    this.ui.elibereaza(...this.victimeScena); this.victimeScena = [];
    this.ui.sfarsitScena(false);
    this.goleste?.();
  }

  async inapoi() {
    if (!this.inScena || !this.stareHarta) return;
    this.generatie++;
    this.incetinireTinta = 1;
    if (this.pauzat) { this.redare = false; this.seteazaPauza(false); } // „Înapoi” din pauză: harta rămîne oprită
    this.sunetLiniste?.(false);
    this.sunetIese?.();
    this.ui.sfarsitScena(false);
    this.seteazaSecventa(true);
    this.ui.elibereaza(...this.victimeScena); this.victimeScena = [];
    this.camera.ocupat = true;
    this.ridicareTinta = 0;
    await pauza(this.miscareRedusa ? 100 : 1200);
    this.inScena = false;
    this.goleste?.();
    this.seteazaTimp(this.t); // petele ascunse pentru momente revin la starea ceasului
    this.camera.mod = 'harta';
    await this.camera.zboara({ ...this.stareHarta, inclinare: INCLINARE_HARTA }, this.miscareRedusa ? 0.01 : 3.2, false);
    this.ui.modScena(false);
    this.camera.ocupat = false;
    this.seteazaSecventa(false);
  }

  /**
   * Saltul la momentul anterior/următor cu scenă, fără să mai așteptăm trecerea timpului.
   * Dintr-o scenă deschisă se zboară direct la scena nouă (fără să mai treacă prin harta generală).
   */
  async salt(dir: 1 | -1) {
    if (this.saltInCurs || (this.secventa && !this.inScena && !this.comemorativ)) return; // în zborul spre o scenă: așteptăm să ajungă
    const e = this.ui.vecin(dir);
    if (e) await this.laMoment(e);
  }

  /** Deschide scena unui moment anume (din „Cronologie” sau din salt); fără loc pe hartă, doar mută ceasul. */
  async laMoment(e: Eveniment) {
    if (this.saltInCurs || (this.secventa && !this.inScena && !this.comemorativ)) return;
    if (this.comemorativ && this.secventa) { this.generatie++; this.seteazaSecventa(false); } // întrerupe numele momentului anterior
    if (e.x === null || e.z === null) {
      if (this.inScena) await this.inapoi();
      this.seteazaTimp(e.t);
      return;
    }
    this.saltInCurs = true;
    try {
      // dintr-o scenă deschisă: zbor direct la scena nouă, fără întoarcerea pe harta generală
      const directa = this.inScena;
      if (directa) this.parasesteScena();
      // ceasul sare chiar înainte de moment; petele dintre timp apar, a momentului se întinde
      this.seteazaTimp(e.t - 0.01);
      const p = this.puncte.find((q) => q.ev === e);
      if (p) this.pete.seteaza(p.i, 'acum', this.ceas);
      // momentele din același minut aflate după acesta în listă se redau după scenă
      this.minutInCurs = e.t; this.redate.clear();
      const k = p ? this.puncte.indexOf(p) : -1;
      for (const q of this.puncte) if (q.t === e.t && this.puncte.indexOf(q) < k) this.redate.add(q);
      this.amanaMinutul(e.t, true); // înainte ca ceasul să numere minutul scenei
      if (p) this.redate.add(p);
      this.t = e.t; this.ui.seteazaTimp(e.t);
      void this.scena(e, this.redare, directa);
    } finally { this.saltInCurs = false; }
  }

  private saltInCurs = false;

  /**
   * Modul comemorativ: harta rămîne 2D, fără scene 3D și fără reconstituirea împușcărilor.
   * Camera coboară de sus spre loc, panoul arată momentul, iar numele celor căzuți apar pe rînd.
   */
  private async momentComemorativ(e: Eveniment) {
    this.seteazaSecventa(true);
    const g0 = this.generatie;
    this.ui.momentScena = e;
    this.ui.arataEveniment(e);
    const ale = this.decedatiScena(e); // variabilă locală: o secvență întreruptă nu atinge momentul care a urmat
    try {
      await this.camera.zboara({ x: e.x!, z: e.z!, dist: 1600, inclinare: INCLINARE_HARTA, azimut: 0 }, this.miscareRedusa ? 0.01 : 2.5, false);
      // fiecare decedat intră în contor odată cu numele lui (amînat de laMoment, eliberat aici)
      this.ui.amana(ale);
      for (const id of ale) {
        const v = this.date.victime.find((x) => x.id === id)!;
        if (g0 !== this.generatie) return;
        this.ui.elibereaza(id);
        await this.ui.numeEfemer(v, this.miscareRedusa);
      }
    } finally {
      if (g0 === this.generatie) { this.ui.elibereaza(...ale); this.seteazaSecventa(false); } // întrerupt: laMoment a mutat ceasul și a golit amînările
    }
  }

  /** Din lista „Cei căzuți”: zbor pe hartă la locul victimei. */
  async laVictima(v: Victima) {
    if (v.x === null || v.z === null) { this.ui.arataSurse(); return; }
    if (this.inScena) await this.inapoi();
    if (v.t !== null && v.t > this.t) this.seteazaTimp(v.t);
    await this.camera.zboara({ x: v.x, z: v.z, dist: 1400, inclinare: INCLINARE_HARTA, azimut: 0 }, this.miscareRedusa ? 0.01 : 2.5, false);
    void this.ui.numeEfemer(v, this.miscareRedusa);
  }

  get secventaActiva() { return this.secventa; }
}
