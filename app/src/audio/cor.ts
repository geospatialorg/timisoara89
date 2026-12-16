// Scandările unei mulțimi: un cor de multe voci strigate, randat o singură dată (OfflineAudioContext) pe lozincă.
//
// Calibrat după înregistrarea de pe străzile Timișoarei din 17 decembrie 1989, difuzată de Europa Liberă
// (YouTube 0REAzcbMwXc, primele 38 s), măsurată în browser:
//  - vocile strigate sînt înalte și foarte diferite între ele: f0 median ~280 Hz, între ~120 și ~480 Hz;
//  - nu e un cor sincron: silabele se topesc într-un vuiet continuu (dinamica doar ~10–15 dB), iar între
//    repetări mulțimea nu tace; ritmul se simte slab: o bătaie la ~0,8 s (scandare lentă), fraza la ~3 s;
//  - vocile sînt sonore (periodicitate mediană ~0,7), dominate de cîteva voci apropiate;
//  - spectrul pe benzi (dB față de total): 80–200: −25, 200–400: −13, 400–800: −3, 800–1600: −4,
//    1600–3200: −13, 3200–6000: −29 (o parte vine din banda radioului; o păstrăm: așa s-a auzit atunci).
// De aceea: ~56 de voci, fiecare cu înălțimea, întîrzierea (±50 ms și distanța), tremurul și respirația ei,
// formanți de vocale strigate, consoane din zgomot; cîțiva strigă liber, peste scandare; fraza ~3 s,
// repetată fără pauză adevărată. Măsurătorile corului randat sînt comparate cu ale înregistrării.

/** Formanții vocalelor strigate (F1 urcă la strigăt), Hz. */
const FORMANTI: Record<string, [number, number, number]> = {
  a: [850, 1300, 2600], e: [620, 1850, 2600], i: [380, 2250, 3000], o: [620, 1000, 2600],
  u: [430, 900, 2400], ă: [620, 1400, 2500], î: [470, 1500, 2500],
};

function vocala(sil: string) {
  const s = sil.toLowerCase();
  if (s.includes('ea') || s.includes('ia')) return 'a';
  if (s.includes('oa')) return 'a';
  return [...s].reverse().find((c) => c in FORMANTI) ?? 'a';
}

/** Ritmul unei lozinci: durata fiecărei silabe (s) și cît urcă vocea pe ea (accentul). */
function ritm(silabe: string[]): Array<{ d: number; ton: number }> {
  const n = silabe.length;
  // scandare lentă: o silabă pe bătaie (~0,8 s) la lozincile scurte, fraza ~3–3,5 s; cele lungi se spun mai repede
  const pas = n <= 4 ? 0.8 : n <= 5 ? 0.62 : n <= 6 ? 0.53 : n <= 8 ? 0.4 : 0.29;
  return silabe.map((_, i) => {
    const ultima = i === n - 1, prima = i === 0;
    return { d: ultima && n > 4 ? pas * 1.7 : pas, ton: ultima ? 0.93 : i === n - 2 ? 1.07 : prima ? 1.04 : 1 };
  });
}

const cache = new Map<string, Promise<AudioBuffer>>();

/** Corul care scandează lozinca de `repetari` ori (randat o singură dată, apoi refolosit). */
export function corScandare(silabe: string[], repetari = 4, voci = 56): Promise<AudioBuffer> {
  const cheie = `${silabe.join('-')}|${repetari}|${voci}`;
  let p = cache.get(cheie);
  if (!p) { p = randeaza(silabe, repetari, voci); cache.set(cheie, p); }
  return p;
}

async function randeaza(silabe: string[], repetari: number, nVoci: number): Promise<AudioBuffer> {
  const sr = 22050;
  const r = ritm(silabe);
  const fraza = r.reduce((a, b) => a + b.d, 0);
  const perioada = Math.max(2.6, fraza + (silabe.length <= 4 ? 0 : 0.3)); // ~3,2 s; bătaia continuă peste frază
  const durata = 0.6 + repetari * perioada + 1.2;
  const ctx = new OfflineAudioContext(2, Math.ceil(durata * sr), sr);
  const zg = ctx.createBuffer(1, sr * 2, sr);
  const dz = zg.getChannelData(0);
  for (let i = 0; i < dz.length; i++) dz[i] = Math.random() * 2 - 1;

  // ieșirea: banda vocilor strigate, ca în înregistrare (400–1600 Hz în față, fără bubuit și fără sîsîit)
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; hp.Q.value = 0.7;
  const hp2 = ctx.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 260; hp2.Q.value = 0.5;
  const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1050; pk.Q.value = 0.9; pk.gain.value = 6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2300; lp.Q.value = 0.6;
  const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 3200; lp2.Q.value = 0.5;
  const out = ctx.createGain(); out.gain.value = 2.6 / Math.sqrt(nVoci);
  out.connect(hp).connect(hp2).connect(pk).connect(lp).connect(lp2).connect(ctx.destination);

  for (let v = 0; v < nVoci; v++) {
    // vocea: bărbați 160–290 Hz, femei și tineri 250–430 Hz (strigat); median ~280 Hz, ca în înregistrare
    const femeie = Math.random() < 0.35;
    const f0 = femeie ? 230 + Math.random() * 150 : 140 + Math.random() * 110;
    const scaraF = (femeie ? 1.12 : 1) * (0.94 + Math.random() * 0.12);
    const dep = Math.random(); // 0 = aproape, 1 = departe
    const intarziere = 0.3 + (Math.random() - 0.5) * 0.1 + dep * 0.14; // nesincronizați
    const volum = Math.exp(-3.6 * dep) * (0.7 + Math.random() * 0.6); // cîteva voci apropiate domină
    const raguseala = 0.05 + Math.random() * 0.17; // cît zgomot de respirație în voce
    const liber = Math.random() < 0.1; // strigă liber, peste scandare

    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const sz = ctx.createBufferSource(); sz.buffer = zg; sz.loop = true;
    const gOsc = ctx.createGain(); gOsc.gain.value = 1 - raguseala * 0.6;
    const gZg = ctx.createGain(); gZg.gain.value = raguseala * 0.9;
    const sursa = ctx.createGain();
    osc.connect(gOsc).connect(sursa); sz.connect(gZg).connect(sursa);
    const f = [0, 1, 2].map((k) => {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = [5, 9, 12][k];
      const g = ctx.createGain(); g.gain.value = [1, 0.55, 0.25][k];
      sursa.connect(b).connect(g);
      return { b, g };
    });
    const env = ctx.createGain(); env.gain.value = 0;
    for (const { g } of f) g.connect(env);
    // consoanele: zgomot sus, scurt
    const cons = ctx.createGain(); cons.gain.value = 0;
    const chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 2200 * scaraF;
    const sc = ctx.createBufferSource(); sc.buffer = zg; sc.loop = true;
    sc.connect(chp).connect(cons);
    const pan = ctx.createStereoPanner(); pan.pan.value = (Math.random() - 0.5) * 1.8;
    const vol = ctx.createGain(); vol.gain.value = volum;
    env.connect(vol); cons.connect(vol); vol.connect(pan).connect(out);

    // tremurul vocii: o plimbare aleatoare a înălțimii, la 40 ms
    const pasJ = 0.04, nJ = Math.ceil(durata / pasJ);
    const jitter = new Float32Array(nJ);
    let w = 0;
    for (let i = 0; i < nJ; i++) { w = w * 0.88 + (Math.random() - 0.5) * 0.03; jitter[i] = f0 * (1 + w); }
    osc.frequency.setValueCurveAtTime(jitter, 0, durata);
    // cei care strigă liber: vocale lungi, la întîmplare, pe toată durata (vuietul dintre fraze)
    if (liber) {
      let tl = Math.random() * 1.5;
      while (tl < durata - 1.5) {
        const d = 0.4 + Math.random() * 1.1;
        const [F1, F2, F3] = FORMANTI[Object.keys(FORMANTI)[Math.floor(Math.random() * 7)]].map((x) => x * scaraF);
        f[0].b.frequency.setValueAtTime(F1, tl); f[1].b.frequency.setValueAtTime(F2, tl); f[2].b.frequency.setValueAtTime(F3, tl);
        osc.detune.setValueAtTime(-150, tl); osc.detune.linearRampToValueAtTime(150 * Math.random(), tl + d * 0.4); osc.detune.linearRampToValueAtTime(-300, tl + d);
        env.gain.setTargetAtTime(0.7, tl, 0.04); env.gain.setTargetAtTime(0, tl + d * 0.8, 0.08);
        tl += d + 0.2 + Math.random() * 1.5;
      }
      osc.start(0); sz.start(0, Math.random()); sc.start(0, Math.random());
      osc.stop(durata); sz.stop(durata); sc.stop(durata);
      continue;
    }
    // contururile de silabă se aplică prin detune (cenți), peste tremur
    let t = intarziere;
    for (let rep = 0; rep < repetari; rep++) {
      const tRep = t;
      silabe.forEach((sil, i) => {
        const { d, ton } = r[i];
        const sare = Math.random() < 0.06; // unii mai scapă cîte o silabă
        const voc = vocala(sil);
        const [F1, F2, F3] = FORMANTI[voc].map((x) => x * scaraF);
        const ts = t + (Math.random() - 0.5) * 0.035;
        f[0].b.frequency.setTargetAtTime(F1, ts, 0.025); f[1].b.frequency.setTargetAtTime(F2, ts, 0.025); f[2].b.frequency.setTargetAtTime(F3, ts, 0.025);
        // înălțimea: un mic „scoop” în sus la atac, accentul frazei, căderea la sfîrșit
        const cents = 1200 * Math.log2(ton);
        osc.detune.setTargetAtTime(cents - 80, ts, 0.01);
        osc.detune.setTargetAtTime(cents, ts + 0.04, 0.03);
        if (i === silabe.length - 1) osc.detune.setTargetAtTime(cents - 250, ts + d * 0.55, 0.12);
        if (!sare) {
          const accent = i === 0 || i === silabe.length - 1 ? 1 : 0.8;
          env.gain.setTargetAtTime(accent, ts + 0.015, 0.03);
          env.gain.setTargetAtTime(accent * 0.6, ts + d * 0.35, 0.1); // vocala ținută (scandare lentă)
          env.gain.setTargetAtTime(0.1, ts + d * 0.72, 0.05);
          if (/^(ș|s|ce|ci|c|t|ț|f|j|h|ch|v)/i.test(sil)) {
            cons.gain.setTargetAtTime(0.5, ts - 0.04, 0.008);
            cons.gain.setTargetAtTime(0, ts + 0.01, 0.015);
          }
        }
        t += d;
      });
      env.gain.setTargetAtTime(0.05, t, 0.12); // după frază vocea nu se oprește de tot
      t = tRep + perioada + (Math.random() - 0.5) * 0.06;
    }
    osc.start(0); sz.start(0, Math.random()); sc.start(0, Math.random());
    osc.stop(durata); sz.stop(durata); sc.stop(durata);
  }
  return ctx.startRendering();
}

/** Un strigăt izolat (o voce aproape): același model de voce, o vocală lungă, cu înălțimea arcuită. */
export function corStrigat(ctx: BaseAudioContext, t: number, zg: AudioBuffer, iesire: AudioNode) {
  const femeie = Math.random() < 0.4;
  const f0 = femeie ? 300 + Math.random() * 180 : 190 + Math.random() * 110;
  const d = 0.35 + Math.random() * 0.7;
  const voc = Object.keys(FORMANTI)[Math.floor(Math.random() * 5)];
  const osc = ctx.createOscillator(); osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f0 * 0.85, t);
  osc.frequency.linearRampToValueAtTime(f0 * 1.12, t + d * 0.35);
  osc.frequency.linearRampToValueAtTime(f0 * 0.8, t + d);
  const sz = ctx.createBufferSource(); sz.buffer = zg; sz.loop = true;
  const gz = ctx.createGain(); gz.gain.value = 0.5;
  const sursa = ctx.createGain();
  osc.connect(sursa); sz.connect(gz).connect(sursa);
  const env = ctx.createGain(); env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.09 + Math.random() * 0.08, t + 0.06);
  env.gain.setTargetAtTime(0, t + d * 0.75, d / 6);
  FORMANTI[voc].forEach((F, k) => {
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = F * (femeie ? 1.12 : 1); b.Q.value = [5, 9, 12][k];
    const g = ctx.createGain(); g.gain.value = [1, 0.55, 0.25][k];
    sursa.connect(b).connect(g).connect(env);
  });
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
  env.connect(lp).connect(iesire);
  osc.start(t); osc.stop(t + d + 0.6); sz.start(t, Math.random()); sz.stop(t + d + 0.6);
}
