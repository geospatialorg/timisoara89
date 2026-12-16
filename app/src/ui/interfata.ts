// Interfața HTML: ceas, bara de timp, saltul între momente, panoul de surse, lista „Cei căzuți”, numele efemere.
import { MAX_DEMONSTRANTI, type Compozitie } from '../scene/reconstituire';
import { formatData, formatOra, type DateIstorice, type Dispozitiv, type Eveniment, type Victima } from '../core/date';

const NUME_VEHICUL: Record<string, string> = { tab: 'TAB', tanc: 'tancuri', camion: 'camioane', aro: 'ARO', auto: 'autoturisme', pompieri: 'mașini de pompieri', troleibuz: 'troleibuze' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const T_MIN = 1 * 1440 + 14 * 60; // 16 dec., 14:00
export const T_MAX = 11 * 1440 - 1; // 25 dec., 23:59: ultimul decedat în stradă (25 dec., ICRAL)

/** Fără diacritice, litere mici: pentru comparat nume de locuri. */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TIP_LOC = /\b(piata|piete|str\.?|strada|strazi|calea|bd\.?|bulevardul|podul|pod|splaiul|aleea|soseaua)\b/;
const GENERICE = new Set(['piata', 'str', 'strada', 'calea', 'bd', 'bulevardul', 'podul', 'pod', 'splaiul', 'aleea', 'soseaua', 'nr', 'din', 'de', 'si', 'la', 'cu', 'a', 'al', 'lui', 'regele']);

/**
 * Numele de azi al locului, dacă s-a schimbat (piață, stradă, cale, bulevard, pod; și CJPCR, IJMI, care nu mai există),
 * ca text pentru paranteza din titlul panoului: „azi Piața Victoriei” sau, cînd locul are mai multe părți,
 * „Calea Girocului: azi Calea Martirilor 1989”. Nu și cînd doar se precizează locul („lângă Podul Decebal” → „Podul Decebal”)
 * sau cînd diferă doar forma („C. Brediceanu”, „str. Ialomița” / „str. Ialomiței”).
 */
export function numeAzi(e: { loc: string; locAzi: string }): string | null {
  if (!e.locAzi) return null;
  const azi = e.locAzi.replace(/\s*\([^)]*\)/g, '').trim(); // precizările din paranteză nu țin de nume
  const a = norm(azi), l = norm(e.loc);
  const institutie = /\b(cjpcr|ijmi)\b/.test(l);
  if (!(TIP_LOC.test(a) && TIP_LOC.test(l)) && !institutie) return null;
  const are = (w: string) => l.includes(w.slice(0, Math.max(4, w.length - 2))) || new RegExp(`\\b${w[0]}\\.`).test(l);
  const cuvinte = a.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !GENERICE.has(w));
  if (!cuvinte.length || cuvinte.every(are)) return null;
  // un singur nume de azi pentru un loc din mai multe părți: spunem care parte s-a redenumit
  const parti = e.loc.split(/\s*(?:;|–|→|×|,)\s*/).filter(Boolean);
  if (parti.length > 1 && azi.split(/\s*[;/]\s*/).length === 1) {
    const fost = /\((?:fost|fostă) ([^)]*)\)/i.exec(e.locAzi)?.[1];
    const vechi = fost ?? (/\bCJPCR\b/.test(e.loc) ? 'CJPCR' : /\bIJMI\b/.test(e.loc) ? 'IJMI' : parti.find((p) => TIP_LOC.test(norm(p))));
    return vechi ? `${vechi}: azi ${azi}` : `azi ${azi}`;
  }
  return `azi ${azi}`;
}

/** Cheia publică a formularului Web3Forms (e făcută să stea în pagină; trimite doar la adresa proiectului). */
const WEB3FORMS_CHEIE = 'f330faba-be74-4ac0-9d2f-5541e48629d8';

export class Interfata {
  onSchimbaTimp: (t: number) => void = () => {};
  onComuta: () => void = () => {};
  onSalt: (dir: 1 | -1) => void = () => {};
  onViteza: (v: number) => void = () => {};
  onPomelnicNume: (v: Victima) => void = () => {};
  onInapoi: () => void = () => {};
  onEveniment: (e: Eveniment) => void = () => {};
  /** din meniul „Cronologie”: deschide scena momentului (sau mută ceasul, dacă momentul nu are loc pe hartă) */
  onMoment: (e: Eveniment) => void = () => {};

  private bara = $<HTMLInputElement>('bara-timp');
  private play = $<HTMLButtonElement>('btn-play');
  private panou = $<HTMLElement>('panou');
  private continut = $<HTMLElement>('panou-continut');
  private nume = $<HTMLElement>('nume-victima');
  /** decedații numărați pînă la ora de pe ceas: [t, persoane, id], în ordinea orei */
  private decedati: Array<[number, number, string]>;
  /** victimele scenei care își așteaptă momentul: intră în contor abia atunci */
  private amanati = new Set<string>();
  private tCurent = T_MIN;
  /** momentele cu scenă (petele de pe hartă, liniile roșii de pe bară), în ordinea orei */
  private momente: Eveniment[];
  /** momentul a cărui scenă e deschisă: saltul pornește de la el, nu de la ceas */
  momentScena: Eveniment | null = null;
  private ultimMoment: Eveniment | null = null;

  constructor(private date: DateIstorice) {
    this.decedati = date.victime.filter((v) => v.statut.startsWith('decedat') && v.t !== null)
      .map((v): [number, number, string] => [v.t!, v.nrPersoane || 1, v.id]).sort((a, b) => a[0] - b[0]);
    const faraData = date.victime.filter((v) => v.statut.startsWith('decedat') && v.t === null).reduce((s, v) => s + (v.nrPersoane || 1), 0);
    $('contor-decedati').title = `Decedații uciși pînă la ora de pe ceas (după ziua și ora împușcării, așa cum le dau sursele; unele ore sînt aproximative). Cei morți mai tîrziu la spital sînt numărați aici, dar nu apar în scene.`
      + (faraData ? ` Încă ${faraData} decedați fără dată cunoscută nu sînt numărați aici; apar în lista „Cei căzuți”.` : '');
    this.momente = date.evenimente.filter((e) => e.x !== null && e.z !== null && (e.importanta <= 1 || e.victime.length > 0) && e.t >= T_MIN && e.t <= T_MAX)
      .sort((a, b) => a.t - b.t);
    $('btn-inapoi-moment').addEventListener('click', () => this.onSalt(-1));
    $('btn-inainte-moment').addEventListener('click', () => this.onSalt(1));
    this.construiesteBara();
    this.bara.addEventListener('input', () => this.onSchimbaTimp(T_MIN + Number(this.bara.value) * (T_MAX - T_MIN)));
    this.play.addEventListener('click', () => this.onComuta());
    $<HTMLSelectElement>('viteza').addEventListener('change', (e) => this.onViteza(Number((e.target as HTMLSelectElement).value)));
    $('panou-inchide').addEventListener('click', () => (this.panou.hidden = true));
    // pe telefon panoul unei scene se deschide restrîns (titlul și începutul), ca să se vadă scena; se extinde la atingere
    $('panou-maner').addEventListener('click', (ev) => { ev.stopPropagation(); this.restrange(!this.panou.classList.contains('restrans')); });
    this.panou.addEventListener('click', (ev) => {
      if (this.panou.classList.contains('restrans') && !(ev.target as HTMLElement).closest('a, #panou-inchide')) this.restrange(false);
    });
    $('btn-surse').addEventListener('click', () => this.arataSurse());
    $('btn-pomelnic').addEventListener('click', () => this.arataPomelnic());
    $('btn-cronologie').addEventListener('click', () => this.arataCronologie());
    $('btn-contact').addEventListener('click', () => this.arataContact());
    $('btn-implementare').addEventListener('click', () => this.arataImplementare());
    // pe ecranele înguste comenzile stau într-un meniu; se închide după alegere
    const meniu = $('btn-meniu'), comenzi = $('comenzi');
    const deschideMeniu = (d: boolean) => { comenzi.classList.toggle('deschis', d); meniu.setAttribute('aria-expanded', String(d)); };
    meniu.addEventListener('click', () => deschideMeniu(!comenzi.classList.contains('deschis')));
    comenzi.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('button') !== meniu) deschideMeniu(false); });
    addEventListener('pointerdown', (ev) => { if (!comenzi.contains(ev.target as Node)) deschideMeniu(false); });
    $('sfarsit-urmator').addEventListener('click', () => this.onSalt(1));
    $('sfarsit-harta').addEventListener('click', () => this.onInapoi());
    $('pomelnic-inchide').addEventListener('click', () => ($('pomelnic').hidden = true));
    $('btn-inapoi').addEventListener('click', () => this.onInapoi());
  }

  private restrange(r: boolean) {
    this.panou.classList.toggle('restrans', r);
    $('panou-maner').setAttribute('aria-expanded', String(!r));
    if (r) this.panou.scrollTop = 0;
  }

  arata() {
    for (const id of ['antet', 'comenzi', 'cronologie']) $(id).hidden = false;
  }

  /** Doar butonul: ❚❚ cînd ceva curge (redarea sau o scenă), ▶ cînd e oprit. */
  seteazaButon(ruleaza: boolean) {
    this.play.textContent = ruleaza ? '❚❚' : '▶';
    this.play.setAttribute('aria-label', ruleaza ? 'Pauză' : 'Redă');
  }

  seteazaTimp(t: number) {
    this.tCurent = t;
    this.bara.value = String((t - T_MIN) / (T_MAX - T_MIN));
    $('ceas').textContent = `${formatData(t)}, ${formatOra(t)}`;
    this.actualizeazaContor();
    this.actualizeazaSalt();
  }

  /** Momentul cu scenă dinaintea (-1) sau de după (1) momentul curent. */
  vecin(dir: 1 | -1): Eveniment | undefined {
    // dintr-o scenă: vecinul din listă (și momentele din același minut au rîndul lor)
    // după „Înapoi”, cu ceasul încă în minutul ei, ultima scenă rămîne reperul (C087 → C090, ambele la 19:00)
    const reper = this.momentScena ?? (this.ultimMoment && Math.abs(this.ultimMoment.t - this.tCurent) < 0.02 ? this.ultimMoment : null);
    const i = reper ? this.momente.indexOf(reper) : -1;
    if (i >= 0) return this.momente[i + dir];
    const ref = this.tCurent;
    return dir > 0 ? this.momente.find((e) => e.t > ref + 0.01 && e !== this.momentScena)
      : [...this.momente].reverse().find((e) => e.t < ref - 0.01 && e !== this.momentScena);
  }

  private actualizeazaSalt() {
    for (const [id, dir, txt] of [['btn-inapoi-moment', -1, 'Momentul anterior'], ['btn-inainte-moment', 1, 'Momentul următor']] as const) {
      const b = $<HTMLButtonElement>(id), e = this.vecin(dir);
      b.disabled = !e;
      b.title = e ? `${txt}: ${formatData(e.t)}, ${formatOra(e.t)} · ${e.loc} (tasta ${dir > 0 ? '→' : '←'})` : txt;
    }
  }

  /**
   * Victimele unei scene intră în contor abia în momentul lor. Se amînă însă doar cele încă nenumărate:
   * cine a intrat o dată în contor nu mai iese (cît timp ceasul merge înainte, contorul nu scade niciodată).
   */
  amana(ids: string[]) {
    for (const id of ids) if (!this.numarati.has(id)) this.amanati.add(id);
    this.actualizeazaContor();
  }
  elibereaza(...ids: string[]) {
    let gasit = false;
    for (const id of ids) gasit = this.amanati.delete(id) || gasit;
    if (gasit) this.actualizeazaContor();
  }
  elibereazaTot() { if (this.amanati.size) { this.amanati.clear(); this.actualizeazaContor(); } }
  private numarati = new Set<string>();

  private actualizeazaContor() {
    let n = 0;
    this.numarati.clear();
    for (const [t, k, id] of this.decedati) {
      if (t > this.tCurent) break;
      if (!this.amanati.has(id)) { n += k; this.numarati.add(id); }
    }
    $('contor-decedati').innerHTML = n ? `<b>${n}</b> ${n === 1 ? 'decedat' : n < 20 ? 'decedați' : 'de decedați'}` : '';
  }

  modScena(scena: boolean) {
    $('btn-inapoi').hidden = !scena;
    if (!scena) { if (this.momentScena) this.ultimMoment = this.momentScena; this.momentScena = null; this.sfarsitScena(false); }
    this.actualizeazaSalt();
  }

  /** Semnul că scena s-a încheiat (animațiile ei s-au terminat): utilizatorul poate trece la momentul următor. */
  sfarsitScena(gata: boolean) {
    const urm = gata ? this.vecin(1) : undefined;
    $('sfarsit-scena').hidden = !gata;
    $('sfarsit-urmator').hidden = !urm;
    if (urm) $('sfarsit-urmator').title = `${formatData(urm.t)}, ${formatOra(urm.t)} · ${urm.loc}`;
    $('btn-inainte-moment').classList.toggle('puls', gata && !!urm);
  }

  // ---------------------------------------------------------------- „Contact” și avertismentul despre date
  arataContact() {
    const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    this.continut.innerHTML = `<h3>Contact</h3>
      <p>Ne puteți trimite feedback cu privire la această aplicație la <a href="mailto:contact@geo-spatial.org">contact@geo-spatial.org</a>,
        pe ${a('https://groups.io/g/geo-spatial', 'lista de discuții')},
        ${a('https://geospatialorg-1.slack.com/join/shared_invite/zt-cle5seo4-u9Bbr_mSV8R_BiROSGWr2A', 'canalul de Slack')}
        sau folosind paginile noastre de social media: ${a('https://www.linkedin.com/company/geo-spatial-org', 'LinkedIn')},
        ${a('https://www.facebook.com/geospatialorg', 'Facebook')}, ${a('https://mastodon.social/@geospatialorg', 'Mastodon')}
        și ${a('https://bsky.app/profile/geo-spatial-org.bsky.social', 'BlueSky')}. Promitem să răspundem la toate mesajele.</p>
      <form id="formular-contact" class="formular" action="https://api.web3forms.com/submit" method="POST">
        <input type="hidden" name="access_key" value="${WEB3FORMS_CHEIE}">
        <input type="hidden" name="subject" value="Timișoara, 16–25 decembrie 1989: mesaj din aplicație">
        <input type="checkbox" name="botcheck" class="capcana" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label>Nume<input type="text" name="name" required autocomplete="name"></label>
        <label>Email<input type="email" name="email" required autocomplete="email" inputmode="email"></label>
        <label>Mesaj<textarea name="message" required rows="5"></textarea></label>
        <button type="submit">Trimite mesajul</button>
        <p class="stare-formular" role="status" aria-live="polite"></p>
      </form>
      <h3 style="margin-top:18px">Despre date</h3>
      <p class="aprox" style="font-size:12px">Majoritatea materialelor au fost prelucrate automat, așa că pot apărea erori importante de poziționare. Unele dintre materialele consultate sînt ele însele contradictorii. În scene am încercat să păstrăm doar clădirile din perioada respectivă, ceea ce a fost dificil în lipsa unor hărți din acea vreme. Unele locuri, străzi și piețe și-au schimbat între timp numele; am încercat să le reconstituim corect, dar nu garantăm corectitudinea lor. Așteptăm semnale pentru corecturi și completări la <a href="mailto:contact@geo-spatial.org">contact@geo-spatial.org</a>.</p>`;
    this.panou.classList.toggle('inalt', true); this.restrange(false); this.panou.hidden = false;
    this.leagaFormular($<HTMLFormElement>('formular-contact'));
  }

  /** Trimite formularul prin Web3Forms fără să părăsim aplicația (cu JavaScript oprit merge trimiterea obișnuită). */
  private leagaFormular(f: HTMLFormElement) {
    const stare = f.querySelector<HTMLElement>('.stare-formular')!;
    const buton = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.reportValidity()) return;
      buton.disabled = true;
      stare.className = 'stare-formular';
      stare.textContent = 'Se trimite…';
      try {
        const r = await fetch(f.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(f) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.success === false) throw new Error(j.message || `HTTP ${r.status}`);
        f.reset();
        stare.classList.add('ok');
        stare.textContent = 'Mulțumim! Mesajul a fost trimis.';
      } catch (e) {
        stare.classList.add('eroare');
        stare.textContent = `Mesajul nu a putut fi trimis (${(e as Error).message}). Ne puteți scrie la contact@geo-spatial.org.`;
      } finally {
        buton.disabled = false;
      }
    });
  }

  // ---------------------------------------------------------------- „Implementare”
  arataImplementare() {
    const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    this.continut.innerHTML = `<h3>Implementare</h3>
      <p class="proiect">Un proiect ${a('https://geo-spatial.org', 'geo-spatial.org')}</p>
      <p><b>Autor:</b> ${a('https://www.linkedin.com/in/vasilecraciunescu', 'Vasile Crăciunescu')}</p>
      <p><b>Codul sursă:</b> ${a('https://github.com/geospatialorg/timisoara89', 'github.com/geospatialorg/timisoara89')}<br>
        <b>Licență:</b> ${a('https://opensource.org/license/mit', 'MIT')}</p>
      <h4 class="sectiune">Tehnologii</h4>
      <ul class="tehnologii">
        <li>${a('https://threejs.org', 'Three.js')} (WebGL): harta și scenele 3D, cu shadere proprii pentru hașuri, pete și ceață</li>
        <li>${a('https://www.typescriptlang.org', 'TypeScript')} și ${a('https://vite.dev', 'Vite')}</li>
        <li>${a('https://github.com/mapbox/earcut', 'earcut')}: triangularea clădirilor, piețelor și apelor</li>
        <li>Web Audio API: sunetul scenelor, sintetizat în browser (fără înregistrări)</li>
        <li>Python, ${a('https://gdal.org', 'GDAL')}, GeoPandas și Shapely: prelucrarea datelor geografice și istorice</li>
        <li>Stereo 70 (EPSG:3844): sistemul de coordonate al datelor</li>
      </ul>
      <h4 class="sectiune">Date</h4>
      <ul class="tehnologii">
        <li>Relief: Copernicus DEM GLO-30</li>
        <li>Clădiri: ${a('https://overturemaps.org', 'Overture Maps')} și ${a('https://www.openstreetmap.org/copyright', 'OpenStreetMap')} (© contribuitorii OpenStreetMap, ODbL), filtrate după World Settlement Footprint Evolution (DLR) ca să rămînă doar ce exista în 1989</li>
        <li>Victime, cronologie, dispozitive: extrase din surse publice (lista completă în <a href="#surse" class="spre-surse">„Surse”</a>)</li>
      </ul>
      <p class="meta">Găzduire statică: aplicația rulează în întregime în browser.</p>`;
    this.continut.querySelector('.spre-surse')?.addEventListener('click', (ev) => { ev.preventDefault(); this.arataSurse(); });
    this.panou.classList.toggle('inalt', true); this.restrange(false); this.panou.hidden = false;
  }

  // ---------------------------------------------------------------- „Cronologie”: toate momentele, pe zile
  arataCronologie() {
    const ev = [...this.date.evenimente].sort((a, b) => a.t - b.t);
    const acum = this.momentScena;
    let zi = '', html = `<h3>Cronologie</h3><div class="meta">${ev.filter((e) => e.tip !== 'victime').length} momente din cronologie și
      ${ev.filter((e) => e.tip === 'victime').length} momente derivate din registrul victimelor (în cursiv). Clic pe un moment cu loc pe hartă îi deschide scena.</div>`;
    for (const e of ev) {
      const z = formatData(e.t);
      if (z !== zi) { html += `${zi ? '</ul>' : ''}<div class="cron-zi">${esc(z)}</div><ul class="cron">`; zi = z; }
      const nv = e.victime.length;
      html += `<li data-id="${esc(e.id)}" class="${e.x !== null ? 'loc' : ''} ${e.tip === 'victime' ? 'derivat' : ''} ${acum === e ? 'acum' : ''}">
        <span class="o">${e.precizieOra === 'exact' ? '' : '≈'}${formatOra(e.t)}</span>
        <span><span class="t">${esc(e.descriere)}</span>${nv && e.tip !== 'victime' ? ` <span class="v">(${nv} ${nv === 1 ? 'ucis' : 'uciși'})</span>` : ''}
        <br><span class="l">${esc(e.loc)}${e.x === null ? ' · fără loc pe hartă' : ''}</span></span></li>`;
    }
    this.continut.innerHTML = html + '</ul>';
    this.continut.querySelectorAll<HTMLElement>('.cron li').forEach((li) => li.addEventListener('click', () => {
      const e = this.date.evenimente.find((x) => x.id === li.dataset.id);
      if (e) this.onMoment(e);
    }));
    this.panou.classList.toggle('inalt', true); this.restrange(false); this.panou.hidden = false;
    this.continut.querySelector('.acum')?.scrollIntoView({ block: 'center' });
  }

  private construiesteBara() {
    const zile = $('bara-zile');
    const proc = (t: number) => ((t - T_MIN) / (T_MAX - T_MIN)) * 100;
    for (let z = 2; z * 1440 < T_MAX; z++) {
      const t = z * 1440;
      zile.insertAdjacentHTML('beforeend', `<i style="left:${proc(t)}%"></i><span style="left:${proc(t)}%">${15 + z}<em> dec.</em></span>`);
    }
    const ev = $('bara-evenimente');
    for (const e of this.date.evenimente) {
      if (e.t < T_MIN || e.t > T_MAX) continue;
      const b = document.createElement('b');
      if (e.importanta === 1) b.className = 'cheie';
      b.style.left = `${proc(e.t)}%`;
      b.title = `${formatOra(e.t)} · ${e.loc}`;
      ev.appendChild(b);
    }
  }

  // ---------------------------------------------------------------- panou
  arataEveniment(e: Eveniment) {
    const victime = e.victime
      .map((id) => this.date.victime.find((v) => v.id === id))
      .filter((v): v is Victima => !!v && v.statut.startsWith('decedat'));
    this.continut.innerHTML = `
      <h3>${esc(e.loc)}${numeAzi(e) ? ` <span class="azi">(${esc(numeAzi(e)!)})</span>` : ''}</h3>
      <div class="meta">${formatData(e.t)}, ${e.precizieOra === 'exact' ? '' : '≈ '}${formatOra(e.t)}${e.tSf ? '–' + formatOra(e.tSf) : ''}</div>
      <p>${esc(e.descriere)}</p>
      ${e.actori ? `<p class="meta">${esc(e.actori)}${e.nr ? ' · ' + esc(e.nr) : ''}</p>` : ''}
      ${e.victimeText ? `<p class="meta">Cronologia: ${esc(e.victimeText)}</p>` : ''}
      ${victime.length && e.tip !== 'victime' ? `<p><b>Uciși aici:</b> ${victime.map((v) => esc(v.nume ?? 'victimă neidentificată')).join(', ')}</p>
        <p class="aprox">Legătura dintre victime și acest moment e ${esc(e.legaturaVictime || 'derivată')}; de verificat.</p>` : ''}
      ${e.tip === 'victime' ? `<p class="aprox">Moment derivat din registrul victimelor: locul și ora sînt cele din registru; cronologia nu îl descrie ca atare.</p>` : ''}
      ${e.citat ? `<blockquote>${esc(e.citat)}</blockquote>` : ''}
      <div class="sursa">Sursa: ${esc(e.sursa)}</div>
      ${e.precizie && e.precizie !== 'exact' ? `<div class="aprox">Loc ${e.precizie === 'necunoscut' ? 'necunoscut' : 'aproximativ (' + esc(e.precizie) + ')'}.</div>` : ''}
      <p class="aprox">Date extrase automat, încă neverificate.</p>`;
    this.panou.classList.toggle('inalt', false); this.restrange(innerWidth <= 700); this.panou.hidden = false;
  }

  /** Ce se vede în scenă și cît de sigur e: dispozitivele și mulțimile, cu estimările semnalate. */
  arataCompozitie(c: Compozitie, sunet: string[] = []) {
    const div = document.createElement('div');
    div.className = 'compozitie';
    const dsp = c.dispozitive.filter((x) => x.figuri > 0 || x.d.vehicule.length);
    const vh = (d: Dispozitiv) => d.vehicule.map((v) => `${v.n}${v.estimat ? '?' : ''} ${NUME_VEHICUL[v.tip]}`).join(', ');
    div.innerHTML = `<h4>În scenă</h4>
      ${c.multimi.map(({ e, figuri, relatari }) => `<p>Mulțime${relatari > 1 ? ` (${relatari} relatări din apropiere; folosită cea mai mare)` : ''}: ${figuri} de figuri
        ${e.multimeEstimata ? `<span class="aprox">(număr neprecizat în sursă${e.nr ? ': „' + esc(e.nr) + '”' : ''}; estimat ${e.multime})</span>` : `<span class="meta">(sursa: ${esc(e.nr)})</span>`}
        ${figuri < (e.multime ?? 0) ? `<span class="meta">; în scenă ${figuri} din ${e.multime} (cît încape pe spațiul public din jur, cel mult ${MAX_DEMONSTRANTI} de figuri${MAX_DEMONSTRANTI < 6000 ? ' pe acest dispozitiv' : ''})</span>` : ''}</p>`).join('')}
      ${dsp.length ? `<ul>${dsp.map(({ d, figuri, vehicule }) => `<li><b>${esc(d.unitate || d.structura)}</b> — ${esc(d.tip)}, ${figuri} figuri
        ${d.efectivEstimat ? `<span class="aprox">(efectiv ${d.efectivText ? '„' + esc(d.efectivText) + '”, estimat' : 'nedocumentat, presupus'})</span>` : ''}
        ${d.vehicule.length ? `; ${esc(vh(d))}` : ''}
        ${vehicule < d.vehicule.reduce((s, v) => s + v.n, 0) ? `<span class="meta"> (pe spațiul public din jur au încăput ${vehicule})</span>` : ''}
        ${oraDispozitiv(d)}
        ${d.foc === 'da' ? '; <i>a deschis focul</i>' : ''}
        <span class="sursa">— ${esc(d.sursa)}</span></li>`).join('')}</ul>` : '<p class="meta">Niciun dispozitiv de forțe documentat aici la această oră.</p>'}
      ${c.dinText.map((v) => `<p>Din textul momentului: ${v.n}${v.estimat ? '?' : ''} ${esc(NUME_VEHICUL[v.tip])}
        ${v.estimat ? '<span class="aprox">(numărul nu e dat în sursă; presupus)</span>' : ''}${v.puse < v.n ? `<span class="meta"> (au încăput ${v.puse})</span>` : ''}</p>`).join('')}
      ${sunet.length ? `<p class="meta">Sunet (sintetizat, nu o înregistrare): ${esc(sunet.join(', '))}.</p>` : ''}
      <p class="aprox">Formațiile (cordon, pază, coloană) și pozițiile figurilor sînt aproximate din documente: tipul, efectivul și locul vin din surse, așezarea pe stradă e generată.</p>`;
    this.continut.querySelector('.compozitie')?.remove();
    this.continut.appendChild(div);
  }

  arataSurse() {
    this.continut.innerHTML = `<h3>Surse</h3><div class="meta">${this.date.surse.length} surse consultate. Lista completă: cercetare/00-registru-surse.md</div>` +
      this.date.surse.map((s) => `<p><b>${esc(s.id)}</b> ${esc(s.autor)}, <i>${esc(s.titlu)}</i>${s.an ? ', ' + esc(s.an) : ''}.
        ${/^https?:/.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">link</a>` : ''}
        <span class="sursa">${esc(s.licenta)}</span></p>`).join('') +
      `<p class="sursa">Relief: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 și © Airbus Defence and Space GmbH 2014-2018, furnizat în programul Copernicus al UE și ESA.
       Clădiri și străzi: © contribuitorii OpenStreetMap (ODbL), Overture Maps Foundation. Filtru 1989: WSF Evolution © DLR (CC BY 4.0).</p>`;
    this.panou.classList.toggle('inalt', true); this.restrange(false); this.panou.hidden = false;
  }

  // ---------------------------------------------------------------- „Cei căzuți” (pomelnicul)
  arataPomelnic() {
    const lista = $('pomelnic-lista');
    const decedati = this.date.victime.filter((v) => v.statut.startsWith('decedat'));
    const numiti = decedati.filter((v) => v.nume).sort((a, b) => (a.nume!.split(' ').pop()! > b.nume!.split(' ').pop()! ? 1 : -1));
    const anonimi = decedati.filter((v) => !v.nume);
    lista.innerHTML = '';
    for (const v of numiti) {
      const li = document.createElement('li');
      li.innerHTML = `<div class="n">${esc(v.nume)}</div>
        <div class="d">${[v.varsta ? `${v.varsta} de ani` : '', v.profesia].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="d">${esc(formatDataText(v))}${v.loc ? ', ' + esc(v.loc) : ''}${v.spital ? ' · a murit la spital' : ''}</div>`;
      if (v.spital) li.classList.add('spital'); // nu are o scenă: în scene sînt doar cei uciși în stradă
      else li.querySelector('.n')!.addEventListener('click', () => { $('pomelnic').hidden = true; this.onPomelnicNume(v); });
      lista.appendChild(li);
    }
    for (const v of anonimi) {
      const li = document.createElement('li');
      li.innerHTML = `<div class="n">${v.nrPersoane > 1 ? `${v.nrPersoane} victime neidentificate` : 'Victimă neidentificată'}</div>
        <div class="d">${esc(formatDataText(v))}${v.zona ? ', ' + esc(v.zona) : ''}</div>`;
      lista.appendChild(li);
    }
    $('pomelnic').hidden = false;
  }

  // ---------------------------------------------------------------- nume efemer (PLAN §5.4 pas 4)
  async numeEfemer(v: Victima, reducere = false) {
    const linii = v.nume
      ? `<div class="n">${esc(v.nume)}</div><div class="d">${[v.varsta ? `${v.varsta} de ani` : '', v.profesia].filter(Boolean).map(esc).join(' · ')}</div>`
      : `<div class="n">Victimă neidentificată</div>`;
    this.nume.innerHTML = `${linii}<div class="d">${esc(formatDataText(v))}${v.loc ? ', ' + esc(v.loc) : ''}</div>`;
    this.nume.classList.add('vizibil');
    await pauza(reducere ? 3500 : 5000);
    this.nume.classList.remove('vizibil');
    await pauza(2000);
  }
}

/** Intervalul dispozitivului și cît de sigur e: metoda completă apare la hover. */
function oraDispozitiv(d: Dispozitiv) {
  if (d.precizieOra === 'exactă') return '';
  const interval = `${formatData(d.t)} ${formatOra(d.t)} – ${d.tSf >= 11 * 1440 ? 'după 25 dec.' : formatData(d.tSf) + ' ' + formatOra(d.tSf)}`;
  const eticheta: Record<string, string> = { sursa: 'perioadă din sursă', reper: 'oră dedusă din cronologie', presupus: 'oră presupusă', zi: 'oră necunoscută (arătat toată ziua)' };
  return `<span class="aprox" title="${esc(d.metodaOra)}">; ${eticheta[d.precizieOra] ?? esc(d.precizieOra)}: ${interval}</span>`;
}

function formatDataText(v: Victima) {
  const m = v.data.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} decembrie ${m[1]}` : v.data;
}

/** Starea de pauză comună: așteptările regiei (`pauza`) și zborurile camerei stau cît e pusă. */
export const stareRedare = { pauzat: false };

/** Așteaptă `ms` de timp care curge (timpul petrecut în pauză nu se socotește). */
export const pauza = (ms: number) => new Promise<void>((r) => {
  let ramas = ms, ultim = performance.now();
  const pas = () => {
    const acum = performance.now();
    if (!stareRedare.pauzat) ramas -= acum - ultim;
    ultim = acum;
    if (ramas <= 0) r(); else setTimeout(pas, Math.min(ramas, 50));
  };
  setTimeout(pas, Math.min(ms, 50));
});
