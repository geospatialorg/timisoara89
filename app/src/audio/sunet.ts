// Sunetul scenelor: sintetizat în browser (Web Audio), fără înregistrări (scandările: vezi cor.ts). Nu e o reconstituire acustică,
// ci o evocare discretă a momentului descris în sursă: mulțimea (murmur, strigăte, scandări), focurile
// (împușcături izolate, rafale), motoarele și șenilele blindatelor, geamuri sparte, flăcări, apa tunurilor.
// Pe hartă nu se aude nimic. În momentul fiecărei victime sunetul se înăbușă și focurile tac.

import { corScandare, corStrigat } from './cor';

/** Ce se aude într-o scenă, cu intensități între 0 și 1. */
export interface ProfilSunet {
  multime: number;      // murmurul mulțimii (după numărul de oameni)
  agitatie: number;     // cît de des se strigă
  scandari: number;     // cît de des se scandează
  lozinci: string[][];  // silabele lozincilor scandate
  ovatii: number;       // aplauze, urale (proclamații, balconul Operei)
  impuscaturi: number;  // focuri izolate
  rafale: number;       // rafale de armă automată / mitralieră
  mitralieraGrea: number; // mitralierele blindatelor (mai grave, mai rare)
  motoare: number;      // motoare diesel (TAB, camioane, tancuri)
  senile: number;       // zgomot de șenile (tancuri în mișcare)
  geamuri: number;      // vitrine, geamuri sparte
  flacari: number;      // incendiu
  apa: number;          // tunuri de apă / furtunurile pompierilor
  descriere: string[];  // ce se aude, pentru panou
}

type Strat = keyof Omit<ProfilSunet, 'lozinci' | 'descriere'>;

export class Sunet {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private filtru!: BiquadFilterNode;   // se închide în momentul victimei (sunet înăbușit)
  private reverb!: ConvolverNode;
  private zgomot!: AudioBuffer;
  private profil: ProfilSunet | null = null;
  private continue: Array<{ stop: () => void }> = [];
  private urmator: Partial<Record<Strat | 'strigat' | 'senila', number>> = {};
  private ceas: number | null = null;
  private activ = false;        // într-o scenă
  private linistit = false;     // momentul victimei
  pornit = true;                // comutatorul utilizatorului

  /** Contextul audio se creează doar după un gest al utilizatorului (cerința browserelor). */
  initializeaza() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.filtru = ctx.createBiquadFilter();
    this.filtru.type = 'lowpass'; this.filtru.frequency.value = 18000; this.filtru.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.master.connect(this.filtru).connect(comp).connect(ctx.destination);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.raspunsOras();
    const intoarcere = ctx.createGain(); intoarcere.gain.value = 0.55;
    this.reverb.connect(intoarcere).connect(this.master);
    this.zgomot = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.zgomot.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  seteazaPornit(p: boolean) {
    this.pornit = p;
    if (!p) this.opreste(0.4);
    else if (this.activ && this.profil) { this.initializeaza(); this.porneste(this.profil); }
  }

  /** Intrarea în scenă: sunetul crește odată cu coborîrea camerei. */
  intra(profil: ProfilSunet, durata = 3.5) {
    this.profil = profil;
    this.activ = true;
    if (!this.pornit) return;
    this.initializeaza();
    if (profil.scandari > 0) this.pregatesteCoruri(profil.lozinci);
    this.porneste(profil, durata);
  }

  /** Ieșirea din scenă (înapoi pe hartă). */
  iese() {
    this.activ = false;
    this.opreste(1.6);
  }

  /** Pauza scenei: totul stă (și sunetul). */
  pauza(p: boolean) {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend(); else if (this.activ && this.pornit) void this.ctx.resume();
  }

  /** Momentul victimei: sunetul se înăbușă și se stinge aproape; focurile tac. */
  liniste(l: boolean) {
    this.linistit = l;
    if (!this.ctx || !this.pornit) return;
    const t = this.ctx.currentTime;
    this.filtru.frequency.cancelScheduledValues(t);
    this.filtru.frequency.setTargetAtTime(l ? 420 : 18000, t, l ? 0.5 : 1.2);
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(l ? 0.16 : 0.62, t, l ? 0.6 : 1.5);
  }

  // ------------------------------------------------------------------ pornire / oprire
  private porneste(p: ProfilSunet, durata = 2) {
    const ctx = this.ctx!;
    void ctx.resume();
    this.opresteContinue();
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(this.linistit ? 0.16 : 0.62, t + durata);
    this.filtru.frequency.setValueAtTime(this.linistit ? 420 : 18000, t);
    // straturile continue
    this.continue.push(this.vant());
    if (p.multime > 0) this.continue.push(this.murmur(p.multime));
    if (p.motoare > 0) this.continue.push(this.motor(p.motoare, p.senile > 0));
    if (p.flacari > 0) this.continue.push(this.foc(p.flacari));
    if (p.apa > 0) this.continue.push(this.jetApa(p.apa));
    // straturile de evenimente: primul la un moment aleator, ca să nu pornească toate deodată
    this.urmator = {};
    for (const k of ['impuscaturi', 'rafale', 'mitralieraGrea', 'scandari', 'ovatii', 'geamuri', 'strigat', 'senila'] as const) {
      this.urmator[k] = t + 1 + Math.random() * 4;
    }
    if (this.ceas === null) this.ceas = window.setInterval(() => this.programeaza(), 120);
  }

  private opreste(dupa: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0, t + dupa);
    window.setTimeout(() => {
      if (this.activ && this.pornit) return; // între timp s-a intrat într-o scenă nouă
      this.opresteContinue();
      if (this.ceas !== null) { clearInterval(this.ceas); this.ceas = null; }
    }, dupa * 1000 + 100);
  }

  private opresteContinue() {
    for (const c of this.continue) c.stop();
    this.continue = [];
  }

  /** Programatorul: pune în coadă evenimentele sonore din următoarea jumătate de secundă. */
  private programeaza() {
    const ctx = this.ctx, p = this.profil;
    if (!ctx || !p || !this.activ || !this.pornit || ctx.state !== 'running') return;
    const pana = ctx.currentTime + 0.5;
    const pas = (k: keyof Sunet['urmator'], rata: number, f: (t: number) => number | void) => {
      if (rata <= 0) return;
      while ((this.urmator[k] ?? 0) < pana) {
        const t = Math.max(this.urmator[k] ?? 0, ctx.currentTime + 0.02);
        const durata = (!this.linistit || k === 'senila') ? (f(t) ?? 0) : 0;
        // intervalul mediu ~ 1/rată secunde, cu variație mare (timp „omenesc”, nu metronom)
        this.urmator[k] = t + durata + (-Math.log(1 - Math.random() * 0.98) / rata);
      }
    };
    pas('impuscaturi', p.impuscaturi * 0.9, (t) => { this.impuscatura(t, 0.35 + Math.random() * 0.65); });
    pas('rafale', p.rafale * 0.18, (t) => this.rafala(t, false));
    pas('mitralieraGrea', p.mitralieraGrea * 0.08, (t) => this.rafala(t, true));
    pas('scandari', p.scandari * 0.12, (t) => this.scandare(t, p.lozinci[Math.floor(Math.random() * p.lozinci.length)], p.multime));
    pas('ovatii', p.ovatii * 0.06, (t) => this.ovatie(t, p.multime));
    pas('geamuri', p.geamuri * 0.12, (t) => { this.geam(t); });
    pas('strigat', p.agitatie * p.multime * 1.6, (t) => { this.strigat(t); });
    pas('senila', p.senile * 7, (t) => { this.clinchet(t, p.senile); });
  }

  // ------------------------------------------------------------------ unelte
  private sursaZgomot(t: number, durata?: number) {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.zgomot; s.loop = durata === undefined;
    s.start(t, Math.random() * 2.5, durata);
    return s;
  }
  private panoramic(pan: number) {
    const p = this.ctx!.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); return p;
  }
  /** iese spre master, cu o parte prin ecoul străzilor */
  private spreIesire(n: AudioNode, ecou: number) {
    n.connect(this.master);
    if (ecou > 0) { const g = this.ctx!.createGain(); g.gain.value = ecou; n.connect(g).connect(this.reverb); }
  }

  /** Ecoul unei străzi cu clădiri: reflexii timpurii și o coadă de ~2 s. */
  private raspunsOras() {
    const ctx = this.ctx!, n = Math.floor(ctx.sampleRate * 2.4), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * 0.35;
      for (const [ms, a] of [[38, 0.5], [71, 0.35], [118, 0.28], [190, 0.2], [260, 0.14]] as const) {
        const k = Math.floor(((ms + c * 7) / 1000) * ctx.sampleRate);
        for (let j = 0; j < 200; j++) d[k + j] += (Math.random() * 2 - 1) * a * (1 - j / 200);
      }
    }
    return b;
  }

  // ------------------------------------------------------------------ straturi continue
  private vant() {
    const ctx = this.ctx!, s = this.sursaZgomot(ctx.currentTime);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0.05;
    s.connect(f).connect(g); this.spreIesire(g, 0);
    return { stop: () => s.stop() };
  }

  /** Murmurul unei mulțimi: multe benzi de zgomot modulate ca silabele vorbite (vociferări). */
  private murmur(n: number) {
    const ctx = this.ctx!, t0 = ctx.currentTime, opriri: Array<() => void> = [];
    const masa = this.sursaZgomot(t0);
    const fm = ctx.createBiquadFilter(); fm.type = 'bandpass'; fm.frequency.value = 520; fm.Q.value = 0.6;
    const gm = ctx.createGain(); gm.gain.value = 0.07 + 0.12 * n;
    masa.connect(fm).connect(gm); this.spreIesire(gm, 0.25);
    opriri.push(() => masa.stop());
    // vocile: benzi de zgomot cu silabe (rampe aleatoare de amplitudine și formant), programate cîte 4 s înainte
    const voci = Array.from({ length: 10 }, () => {
      const s = this.sursaZgomot(t0);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300 + Math.random() * 1500; f.Q.value = 2.2;
      const g = ctx.createGain(); g.gain.value = 0;
      const p = this.panoramic((Math.random() - 0.5) * 1.6);
      s.connect(f).connect(g).connect(p); this.spreIesire(p, 0.3);
      opriri.push(() => s.stop());
      return { f, g, t: t0 };
    });
    const programeaza = () => {
      const pana = ctx.currentTime + 4;
      for (const v of voci) {
        v.t = Math.max(v.t, ctx.currentTime);
        while (v.t < pana) {
          const d = 0.09 + Math.random() * 0.25;
          v.g.gain.setTargetAtTime(Math.random() < 0.3 ? 0 : (0.02 + 0.05 * n) * Math.random(), v.t, d / 3);
          v.f.frequency.setTargetAtTime(300 + Math.random() * 1500, v.t, d / 2);
          v.t += d;
        }
      }
    };
    programeaza();
    const ceas = window.setInterval(programeaza, 2000);
    opriri.push(() => clearInterval(ceas));
    return { stop: () => opriri.forEach((o) => o()) };
  }

  /** Motoarele diesel ale blindatelor și camioanelor; cu șenile, un huruit mai grav. */
  private motor(intensitate: number, senile: boolean) {
    const ctx = this.ctx!, t0 = ctx.currentTime;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = senile ? 160 : 220;
    const g = ctx.createGain(); g.gain.value = 0.09 * intensitate;
    const am = ctx.createGain(); am.gain.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = senile ? 9 : 13;
    const ad = ctx.createGain(); ad.gain.value = 0.3; lfo.connect(ad).connect(am.gain);
    const osc = [senile ? 31 : 38, senile ? 46.5 : 57].map((f) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * (0.97 + Math.random() * 0.06);
      o.connect(lp); o.start(t0); return o;
    });
    lp.connect(am).connect(g); this.spreIesire(g, 0.15);
    lfo.start(t0);
    return { stop: () => { osc.forEach((o) => o.stop()); lfo.stop(); } };
  }

  /** Flăcări: un vuiet grav și trosnituri. */
  private foc(intensitate: number) {
    const ctx = this.ctx!, t0 = ctx.currentTime;
    const s = this.sursaZgomot(t0);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0.08 * intensitate;
    s.connect(f).connect(g); this.spreIesire(g, 0.1);
    let activ = true;
    const trosnet = () => {
      if (!activ || !this.ctx) return;
      if (this.ctx.state === 'running' && !this.linistit) {
        const t = this.ctx.currentTime + 0.02;
        const c = this.sursaZgomot(t, 0.03);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200 + Math.random() * 2500; bp.Q.value = 4;
        const gc = ctx.createGain(); gc.gain.setValueAtTime(0.25 * intensitate * Math.random(), t); gc.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
        c.connect(bp).connect(gc).connect(this.panoramic(Math.random() - 0.5)).connect(this.master);
      }
      window.setTimeout(trosnet, 30 + Math.random() * 180);
    };
    trosnet();
    return { stop: () => { activ = false; s.stop(); } };
  }

  /** Jetul unui tun de apă. */
  private jetApa(intensitate: number) {
    const ctx = this.ctx!, s = this.sursaZgomot(ctx.currentTime);
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400;
    const g = ctx.createGain(); g.gain.value = 0.05 * intensitate;
    s.connect(f).connect(g).connect(this.panoramic(0.4)); this.spreIesire(g, 0.2);
    return { stop: () => s.stop() };
  }

  // ------------------------------------------------------------------ evenimente sonore
  /** O împușcătură: pocnetul (zgomot cu atac de 1 ms), bubuitura grava și ecoul străzii. */
  private impuscatura(t: number, aproape: number, grea = false) {
    const ctx = this.ctx!;
    const s = this.sursaZgomot(t, 0.6);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(grea ? 3500 : 2500 + 5000 * aproape, t);
    lp.frequency.exponentialRampToValueAtTime(grea ? 300 : 600, t + 0.12);
    const g = ctx.createGain();
    const v = (grea ? 0.75 : 0.55) * (0.25 + 0.75 * aproape);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.001, t + (grea ? 0.35 : 0.22));
    const pan = this.panoramic((Math.random() - 0.5) * 1.4);
    s.connect(lp).connect(g).connect(pan);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(grea ? 95 : 130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    const go = ctx.createGain(); go.gain.setValueAtTime(v * (grea ? 1.1 : 0.7), t); go.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(go).connect(pan); o.start(t); o.stop(t + 0.2);
    // departe: mai mult ecou decît sunet direct
    this.spreIesire(pan, 0.35 + 0.6 * (1 - aproape));
  }

  /** O rafală: 4–14 focuri la ~10 pe secundă (armă automată) sau mai grave și mai rare (mitralieră de blindat). */
  private rafala(t: number, grea: boolean) {
    const n = grea ? 5 + Math.floor(Math.random() * 9) : 4 + Math.floor(Math.random() * 11);
    const pas = grea ? 0.105 : 0.088, aproape = 0.3 + Math.random() * 0.7;
    for (let i = 0; i < n; i++) this.impuscatura(t + i * pas + (Math.random() - 0.5) * 0.012, aproape * (0.92 + Math.random() * 0.08), grea);
    return n * pas;
  }

  /** Un strigăt dintr-o mulțime: o voce strigată (formanți, respirație), cu înălțimea arcuită. */
  private strigat(t: number) {
    const pan = this.panoramic((Math.random() - 0.5) * 1.6);
    corStrigat(this.ctx!, t, this.zgomot, pan);
    this.spreIesire(pan, 0.55);
  }

  /** Corurile gata randate, pe lozincă. */
  private coruri = new Map<string, AudioBuffer>();

  /** Pregătește (în fundal) corurile lozincilor scenei. */
  private pregatesteCoruri(lozinci: string[][]) {
    for (const l of lozinci) {
      const k = l.join('-');
      if (this.coruri.has(k)) continue;
      void corScandare(l, 5).then((b) => {
        // normalizat la vîrf 0,9
        let m = 0;
        for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) m = Math.max(m, Math.abs(x));
        if (m > 0) for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= 0.9 / m; }
        this.coruri.set(k, b);
      });
    }
  }

  /** O scandare: corul mulțimii (randat o dată pe lozincă), cu ecoul piețelor. */
  private scandare(t: number, silabe: string[], multime: number) {
    const b = this.coruri.get(silabe.join('-'));
    if (!b) return 0; // încă se randează: data viitoare
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = b;
    s.playbackRate.value = 0.97 + Math.random() * 0.06;
    const g = ctx.createGain(); g.gain.value = 0.12 + 0.3 * multime;
    const pan = this.panoramic((Math.random() - 0.5) * 0.6);
    s.connect(g).connect(pan); this.spreIesire(pan, 0.75);
    s.start(t);
    return b.duration / s.playbackRate.value - 1.5; // următoarea poate începe cînd aceasta se stinge
  }

  /** Urale și aplauze: o creștere a murmurului și multe pocnituri scurte. */
  private ovatie(t: number, multime: number) {
    const ctx = this.ctx!, d = 4 + Math.random() * 4;
    const s = this.sursaZgomot(t, d + 1);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12 + 0.18 * multime, t + 1.2);
    g.gain.setTargetAtTime(0, t + d - 1, 0.8);
    s.connect(bp).connect(g); this.spreIesire(g, 0.4);
    for (let i = 0; i < d * 45; i++) {
      const tc = t + Math.random() * d, c = this.sursaZgomot(tc, 0.02);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 1200; f.Q.value = 1.5;
      const gc = ctx.createGain(); gc.gain.setValueAtTime(0.06 * Math.random(), tc); gc.gain.exponentialRampToValueAtTime(0.001, tc + 0.02);
      c.connect(f).connect(gc).connect(this.master);
    }
    return d;
  }

  /** Geamuri / vitrine sparte: un pocnet și cioburi care sună scurt, înalt. */
  private geam(t: number) {
    const ctx = this.ctx!, pan = this.panoramic((Math.random() - 0.5) * 1.4);
    for (let i = 0; i < 22; i++) {
      const tc = t + Math.pow(Math.random(), 2) * 0.7;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2500 + Math.random() * 4500;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.03 + Math.random() * 0.05, tc); g.gain.exponentialRampToValueAtTime(0.0005, tc + 0.05 + Math.random() * 0.15);
      o.connect(g).connect(pan); o.start(tc); o.stop(tc + 0.25);
    }
    const s = this.sursaZgomot(t, 0.3);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    s.connect(hp).connect(g).connect(pan); this.spreIesire(pan, 0.3);
  }

  /** Un zale de șenilă: clinchet metalic scurt. */
  private clinchet(t: number, intensitate: number) {
    const ctx = this.ctx!, s = this.sursaZgomot(t, 0.05);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700 + Math.random() * 1400; bp.Q.value = 5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.09 * intensitate, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    s.connect(bp).connect(g); this.spreIesire(g, 0.15);
  }
}

// ------------------------------------------------------------------ profilul unei scene
interface Lozinca { text: string; sil: string[] }
const L = (text: string, sil: string) => ({ text, sil: sil.split(' ') });

/** Lozincile pomenite chiar în textul momentului (au prioritate). */
const LOZINCI: Array<[RegExp, Lozinca]> = [
  [/jos ceau/i, L('Jos Ceaușescu!', 'Jos Ceau șes cu')],
  [/vrem libertate/i, L('Vrem libertate!', 'Vrem li ber ta te')],
  [/libertate/i, L('Libertate!', 'Li ber ta te')],
  [/armat[aă].*(cu noi|nu uita)/i, L('Armata e cu noi!', 'Ar ma ta e cu noi')],
  // („Timișoara” nu se caută în text: numele orașului apare peste tot; lozinca intră din lista pe zile)
];

const ZI = 1440, ORA = 60;
/**
 * Lozincile pe zile, după lista dată de autorul proiectului (cercetare/00-registru-surse.md, „Scandările pe zile”).
 * de/pana: minute de la 15 dec. 00:00; cond: doar cu forțe în scenă, doar după ce s-a tras, doar la Catedrală.
 */
const LOZINCI_ZILE: Array<Lozinca & { de: number; pana: number; cond?: 'forte' | 'foc' | 'catedrala' }> = [
  // 16 decembrie: ruptura față de regim
  { ...L('Jos Ceaușescu!', 'Jos Ceau șes cu'), de: 1 * ZI + 13 * ORA, pana: 3 * ZI },
  { ...L('Vrem pîine!', 'Vrem pîi ne'), de: 1 * ZI + 13 * ORA, pana: 2 * ZI + 6 * ORA },
  { ...L('Vrem căldură!', 'Vrem căl du ră'), de: 1 * ZI + 13 * ORA, pana: 2 * ZI + 6 * ORA },
  { ...L('Vrem lumină!', 'Vrem lu mi nă'), de: 1 * ZI + 13 * ORA, pana: 2 * ZI + 6 * ORA },
  { ...L('Români, veniți cu noi!', 'Ro mî ni ve niți cu noi'), de: 1 * ZI + 17 * ORA, pana: 2 * ZI + 6 * ORA },
  { ...L('Jos comunismul!', 'Jos co mu nis mul'), de: 2 * ZI, pana: 2 * ZI + 4 * ORA, cond: 'catedrala' },
  // 17 decembrie: ziua represiunii armate
  { ...L('Fără violență!', 'Fă ră vi o len ță'), de: 2 * ZI + 6 * ORA, pana: 3 * ZI, cond: 'forte' },
  { ...L('Libertate!', 'Li ber ta te'), de: 2 * ZI + 6 * ORA, pana: 3 * ZI },
  { ...L('Jos dictatorul!', 'Jos dic ta to rul'), de: 2 * ZI + 6 * ORA, pana: 3 * ZI },
  { ...L('Criminalii!', 'Cri mi na lii'), de: 2 * ZI + 16 * ORA, pana: 4 * ZI, cond: 'foc' },
  { ...L('Asasinii!', 'A sa si nii'), de: 2 * ZI + 16 * ORA, pana: 4 * ZI, cond: 'foc' },
  // 18–19 decembrie: rezistență și grevă în fabrici
  { ...L('Nu trageți, sîntem frații voștri!', 'Nu tra geți sîn tem fra ții voș tri'), de: 3 * ZI, pana: 5 * ZI, cond: 'forte' },
  { ...L('Vrem morții înapoi!', 'Vrem mor ții î na poi'), de: 3 * ZI, pana: 5 * ZI },
  { ...L('Grevă generală!', 'Gre vă ge ne ra lă'), de: 4 * ZI, pana: 5 * ZI },
  // 20 decembrie: primul oraș liber
  { ...L('Armata e cu noi!', 'Ar ma ta e cu noi'), de: 5 * ZI, pana: 6 * ZI },
  { ...L('Noi sîntem poporul!', 'Noi sîn tem po po rul'), de: 5 * ZI + 19 * ORA, pana: 6 * ZI },
  { ...L('Nu vă fie frică, Ceaușescu pică!', 'Nu vă fi e fri că Ceau șes cu pi că'), de: 5 * ZI, pana: 6 * ZI },
  { ...L('Azi în Timișoara, mîine-n toată țara!', 'Azi în Ti mi șoa ra mîi ne-n toa tă ța ra'), de: 5 * ZI, pana: 6 * ZI },
  // 21–22 decembrie: solidaritate cu Bucureștiul și victoria
  { ...L('Bucureștiul e cu noi!', 'Bu cu reș tiul e cu noi'), de: 6 * ZI, pana: 7 * ZI + 13 * ORA },
  { ...L('Timișoara, București!', 'Ti mi șoa ra Bu cu rești'), de: 6 * ZI, pana: 7 * ZI + 13 * ORA },
  { ...L('Ole, ole, Ceaușescu nu mai e!', 'O le o le Ceau șes cu nu mai e'), de: 7 * ZI + 12 * ORA + 10, pana: 8 * ZI },
];

/**
 * Ce se aude într-o scenă, după ce spune sursa (tipul momentului, descrierea, citatul) și după ce e în scenă
 * (cîți oameni, ce vehicule, dacă e un tun de apă). Fără victime și fără focuri în text, nu se trage.
 */
export function profilScena(
  e: { t: number; tip: string; loc: string; descriere: string; citat: string; actori: string; nr: string; multime?: number | null },
  scena: { demonstranti: number; forte: number; tancuri: number; blindate: number; alteVehicule: number; tunApa: boolean; victime: number },
): ProfilSunet {
  const text = `${e.descriere} ${e.citat} ${e.actori} ${e.nr}`.toLowerCase();
  const are = (r: RegExp) => r.test(text);
  const descriere: string[] = [];
  const n = Math.max(scena.demonstranti, Math.min(e.multime ?? 0, 100000));
  const multime = n > 0 ? Math.min(1, Math.log10(1 + n) / 4.6) : 0;
  if (multime > 0) descriere.push('murmurul mulțimii');

  // focurile: doar dacă sursa le pomenește (sau momentul e o deschidere a focului)
  // pe 16 decembrie nu s-a tras (focul s-a deschis pe 17, după-amiaza); „trage pantograful” nu e o împușcătură
  const foc = e.t >= 2 * 1440 && (e.tip === 'deschiderea_focului'
    || are(/\btrag\p{L}*( \p{L}+)? (în|asupra|cu arma|rafal|foc)|împușc|focul|foc asupra|focuri|cartuș/u));
  const rafaleText = are(/rafal|mitralier|salv|concertat|cartuș|schimburi de focuri/);
  const blindateTrag = foc && (are(/blindat|\btab|transportor/) || scena.blindate > 0);
  const impuscaturi = foc ? Math.min(1, 0.5 + scena.victime * 0.08) : 0;
  const rafale = foc ? (rafaleText ? 1 : 0.55) : 0;
  const mitralieraGrea = blindateTrag ? (are(/blindat|transportor/) ? 0.8 : 0.4) : 0;
  if (foc) descriere.push('împușcături', 'rafale de armă automată');
  if (mitralieraGrea) descriere.push('mitralierele blindatelor');

  // mulțimea: scandări cînd sursa le pomenește sau cînd e o adunare/marș/proclamație fără focuri
  // ce se scandează: întîi ce pomenește sursa momentului, apoi lozincile documentate ale zilei (și ale situației)
  const alese: Lozinca[] = LOZINCI.filter(([r]) => r.test(text)).map(([, s]) => s);
  const laCatedrala = /catedral/i.test(`${e.loc} ${e.descriere}`);
  for (const z of LOZINCI_ZILE) {
    if (e.t < z.de || e.t >= z.pana || alese.some((a) => a.text === z.text)) continue;
    if (z.cond === 'forte' && scena.forte === 0) continue;
    if (z.cond === 'foc' && !foc && !(e.t >= 2 * ZI + 17 * ORA)) continue; // după primele rafale (17 dec., ~16:30–17:00)
    if (z.cond === 'catedrala' && !laCatedrala) continue;
    alese.push(z);
  }
  if (!alese.length) alese.push(L('Libertate!', 'Li ber ta te'));
  const lozinci = alese.map((a) => a.sil);
  const scandeaza = are(/scand|lozinc|strig/) || (!foc && ['adunare', 'marș', 'declarație', 'confruntare'].includes(e.tip));
  const scandari = multime > 0 && scandeaza ? (foc ? 0.5 : 1) : 0;
  if (scandari) descriere.push(`scandări (${alese.slice(0, 4).map((a) => `„${a.text}”`).join(', ')}${alese.length > 4 ? ' …' : ''})`);
  const agitatie = multime > 0 ? (foc ? 0.9 : e.tip === 'confruntare' ? 0.8 : e.tip === 'adunare' || e.tip === 'marș' ? 0.45 : 0.25) : 0;
  if (agitatie > 0.5) descriere.push('strigăte');
  const ovatii = multime > 0 && (e.tip === 'declarație' || are(/proclam|balcon/)) ? 1 : 0;
  if (ovatii) descriere.push('urale și aplauze');

  const senile = scena.tancuri > 0 && (e.tip === 'deplasare_trupe' || e.tip === 'confruntare' || are(/tanc|șenil/)) ? Math.min(1, 0.5 + scena.tancuri * 0.1) : 0;
  const motoare = scena.tancuri + scena.blindate + scena.alteVehicule > 0 ? Math.min(1, 0.3 + (scena.tancuri + scena.blindate) * 0.08 + scena.alteVehicule * 0.04) : 0;
  if (senile) descriere.push('zgomot de șenile');
  else if (motoare) descriere.push('motoarele vehiculelor');
  const geamuri = are(/vitrin|geam|spart/) ? 1 : 0;
  if (geamuri) descriere.push('geamuri sparte');
  const flacari = are(/incendi|arde|flăcăr|foc la/) ? 1 : 0;
  if (flacari) descriere.push('flăcări');
  const apa = scena.tunApa || are(/furtun|tun de apă|pompier/) ? 1 : 0;
  if (apa) descriere.push('jeturi de apă');
  // momentele de după: trupul pe trepte, încărcarea cadavrelor — liniște
  const liniste = are(/zace|cadavr|trupul/);
  if (liniste) return { multime: multime * 0.25, agitatie: 0, scandari: 0, lozinci, ovatii: 0, impuscaturi: 0, rafale: 0, mitralieraGrea: 0,
    motoare: motoare * 0.5, senile: 0, geamuri: 0, flacari: 0, apa: 0, descriere: ['aproape liniște'] };
  return { multime, agitatie, scandari, lozinci, ovatii, impuscaturi, rafale, mitralieraGrea, motoare, senile, geamuri, flacari, apa, descriere };
}
