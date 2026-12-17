// Timișoara, decembrie 1989 — punctul de intrare.
import * as THREE from 'three';
import { Camera } from './core/camera';
import { incarcaDate, formatData, formatOra } from './core/date';
import { Regie } from './core/regie';
import { incarcaStraturi } from './map/straturi';
import { incarcaCladiri, uniformeCladiri } from './scene/cladiri';
import { incarcaIconice } from './scene/iconice';
import { construiesteTrepte, inaltimeTrepte } from './scene/trepte';
import { incarcaTeren } from './scene/teren';
import { Oameni } from './scene/oameni';
import { multimeDemo } from './scene/demo';
import { azimutLiber, cadruScena, compune, depanare, vedereLibera } from './scene/reconstituire';
import { Etichete } from './ui/etichete';
import { Interfata } from './ui/interfata';
import { Sunet, profilScena, type ProfilSunet } from './audio/sunet';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const parametri = new URLSearchParams(location.search);

/** Opțiunile de la intrare: explicația fiecăreia, la trecerea mouse-ului, la focalizare sau la atingere (sub opțiuni). */
function initOptiuni() {
  const linie = $('explicatie-optiune');
  for (const l of document.querySelectorAll<HTMLElement>('.comutator')) {
    const input = l.querySelector('input')!;
    const arata = () => {
      linie.textContent = `${l.querySelector('.eticheta')!.textContent} (${input.checked ? 'activat' : 'dezactivat'}): ${l.dataset.explicatie}`;
    };
    input.addEventListener('focus', arata);
    input.addEventListener('change', arata);
    l.addEventListener('pointerenter', arata);
  }
}

async function start() {
  initOptiuni();
  const canvas = $<HTMLCanvasElement>('scena');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // pe telefoane densitatea mare costă mult (mii de figuri hașurate): plafonăm la 1,5
  const mobil = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobil ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scena = new THREE.Scene();
  const camera = new Camera(canvas);

  const buton = $<HTMLButtonElement>('intra');
  const [teren, date] = await Promise.all([incarcaTeren(), incarcaDate()]);
  camera.setLimite(teren.extent);
  const [straturi, cladiri, iconice] = await Promise.all([incarcaStraturi(teren), incarcaCladiri(), incarcaIconice()]);
  cladiri.ascundeOsm(iconice.ascunse);
  scena.add(teren.mesh, straturi.grup, cladiri.grup, iconice.grup);
  // treptele Catedralei: volumul lor și înălțimea solului pe ele (oamenii și petele stau pe treaptă)
  const solTeren = teren.inaltime.bind(teren);
  scena.add(construiesteTrepte(date.trepte ?? [], solTeren));
  teren.inaltime = (x: number, z: number) => solTeren(x, z) + inaltimeTrepte(x, z);
  if (parametri.has('verificare')) uniformeCladiri.uVerificare.value = 1; // culori după status_1989

  const etichete = new Etichete($('etichete'), teren);
  await etichete.incarca();

  const ui = new Interfata(date);
  const regie = new Regie(date, camera, teren, cladiri, ui, [teren.mesh.material as THREE.ShaderMaterial, ...straturi.materiale]);
  scena.add(regie.pete.mesh);

  ui.onSchimbaTimp = (t) => regie.seteazaTimp(t);
  ui.onComuta = () => regie.comuta();
  ui.onMoment = (e) => void regie.laMoment(e);
  ui.onSalt = (dir) => void regie.salt(dir);
  // tastatura: spațiu = pauză / reluare; ← → = momentul anterior / următor (nu cînd e activ un cîmp)
  addEventListener('keydown', (ev) => {
    const tinta = ev.target as HTMLElement;
    if (ev.code === 'Space' && !tinta?.closest?.('input, select, textarea, button')) { ev.preventDefault(); regie.comuta(); }
    else if (ev.code === 'KeyM' && !tinta?.closest?.('input, select, textarea')) comutaSunet();
    else if ((ev.code === 'ArrowRight' || ev.code === 'ArrowLeft') && !tinta?.closest?.('input, select, textarea')) {
      ev.preventDefault();
      void regie.salt(ev.code === 'ArrowRight' ? 1 : -1);
    }
  });
  ui.onViteza = (v) => (regie.viteza = v);
  ui.onInapoi = () => void regie.inapoi();
  ui.onPomelnicNume = (v) => void regie.laVictima(v);

  // sunetul scenelor (sintetizat), dezactivabil: butonul „Sunet”, tasta M, opțiunea de la intrare
  const sunet = new Sunet();
  const btnSunet = $<HTMLButtonElement>('btn-sunet');
  const arataSunet = () => {
    btnSunet.textContent = sunet.pornit ? 'Sunet pornit' : 'Sunet oprit';
    btnSunet.setAttribute('aria-pressed', String(sunet.pornit));
  };
  const comutaSunet = (p = !sunet.pornit) => {
    sunet.seteazaPornit(p);
    try { localStorage.setItem('t89-sunet', p ? '1' : '0'); } catch { /* fără stocare */ }
    arataSunet();
  };
  btnSunet.addEventListener('click', () => comutaSunet());
  try { if (localStorage.getItem('t89-sunet') === '0') $<HTMLInputElement>('opt-sunet').checked = false; } catch { /* fără stocare */ }
  let profilCurent: ProfilSunet | null = null;
  regie.sunetIntra = () => { if (profilCurent) sunet.intra(profilCurent, regie.miscareRedusa ? 0.5 : 3.5); };
  regie.sunetIese = () => sunet.iese();
  regie.sunetLiniste = (l) => sunet.liniste(l);
  regie.sunetPauza = (p) => sunet.pauza(p);

  // oamenii și vehiculele scenelor, compuși din dispozitive și mulțimi (aproximativ)
  const oameni = new Oameni();
  scena.add(oameni.grup);
  regie.compune = async (e, victime) => {
    const c = await compune(e, date, teren, victime);
    oameni.seteaza(c.oameni);
    oameni.seteazaVehicule(c.vehicule);
    oameni.seteazaVictime(c.victime);
    profilCurent = profilScena(e, {
      demonstranti: c.oameni.filter((o) => o.tip === 0).length,
      forte: c.oameni.filter((o) => o.tip !== 0).length,
      tancuri: c.vehicule.filter((v) => v.tip === 'tanc').length,
      blindate: c.vehicule.filter((v) => v.tip === 'tab').length,
      alteVehicule: c.vehicule.filter((v) => v.tip !== 'tanc' && v.tip !== 'tab').length,
      tunApa: c.dispozitive.some((x) => x.d.tip === 'tun de apă' && x.figuri > 0),
      victime: victime.length,
    });
    ui.arataCompozitie(c, profilCurent.descriere);
    return cadruScena(e, c);
  };
  regie.goleste = () => { oameni.seteaza([]); oameni.seteazaVehicule([]); oameni.seteazaVictime([]); };
  regie.stinge = (id, ceas) => { oameni.stinge(id, ceas); return oameni.pozVictime.has(id); };
  regie.pozitieVictima = (id) => oameni.pozVictime.get(id);
  regie.azimutLiber = azimutLiber;
  regie.vedereLibera = vedereLibera;

  // ?demo: scenă demonstrativă de stil (oameni hașurați); NU e reconstituire
  let demo: null | (() => void) = null;
  if (parametri.has('demo')) {
    regie.compune = regie.goleste = regie.stinge = regie.pozitieVictima = regie.azimutLiber = regie.vedereLibera = null;
    regie.sunetIntra = regie.sunetIese = regie.sunetLiniste = regie.sunetPauza = null;
    const { oameni: lista, centru } = await multimeDemo(teren, Number(parametri.get('demo')) || 3000);
    oameni.seteaza(lista);
    demo = () => {
      const b = document.createElement('div');
      b.className = 'banda-demo';
      b.textContent = 'Scenă demonstrativă de stil: mulțimea și cordonul sînt inventate, nu reconstituite.';
      document.body.appendChild(b);
      void regie.scena({ id: 'DEMO', t: regie.t, tSf: null, precizieOra: 'exact', loc: 'Piața Operei (demonstrație de stil)', locAzi: 'Piața Victoriei',
        zona: '', tip: 'demo', descriere: 'Prototip vizual (faza 3): demonstranți gri din hașuri care tremură; forțele brun-cazon, fixe; trupe MI cu căști albe; cîțiva securiști în civil, bruni, în mulțime.',
        actori: '', nr: `${lista.length} de figuri`, importanta: 1, sursa: '—', citat: '', x: centru[0], z: centru[1], precizie: 'exact', raza: null, victime: [] }, false);
    };
  }

  // click (nu tragere) pe o pată
  let jos: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (jos = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    // atingerea pe ecran tactil e mai puțin precisă: toleranță mai mare și rază de alegere mai mare
    const tactil = e.pointerType === 'touch';
    if (!jos || camera.gestMulti || Math.hypot(e.clientX - jos.x, e.clientY - jos.y) > (tactil ? 10 : 4) || regie.secventaActiva) return;
    const p = regie.alege(e.clientX, e.clientY, canvas.clientWidth, canvas.clientHeight, tactil ? 26 : 14);
    if (!p) return;
    if (p.ev) { regie.seteazaRedare(false); void regie.scena(p.ev, false); }
    else if (p.vi) void ui.numeEfemer(p.vi, regie.miscareRedusa);
  });

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.redimensioneaza(innerWidth, innerHeight);
  });

  // ecranul de deschidere
  buton.disabled = false;
  buton.textContent = 'Intră';
  const reducere = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $<HTMLInputElement>('opt-miscare').checked = reducere;
  buton.addEventListener('click', () => {
    regie.comemorativ = $<HTMLInputElement>('opt-comemorativ').checked;
    regie.miscareRedusa = $<HTMLInputElement>('opt-miscare').checked;
    // contextul audio trebuie creat în gestul utilizatorului (clicul pe „Intră”)
    const cuSunet = $<HTMLInputElement>('opt-sunet').checked;
    if (cuSunet) sunet.initializeaza();
    comutaSunet(cuSunet);
    $('deschidere').classList.add('ascuns');
    setTimeout(() => ($('deschidere').hidden = true), 1700);
    ui.arata();
    void camera.zboara({ x: 300, z: -300, dist: 9000 }, regie.miscareRedusa ? 0.01 : 3, false).then(() => demo?.());
  });

  // bucla
  let ultim = performance.now();
  let ultimaEticheta = 0;
  const bucla = (acum: number) => {
    const dt = Math.min((acum - ultim) / 1000, 0.1);
    ultim = acum;
    // panoul din dreapta acoperă o parte din scenă: punctul privit rămîne în mijlocul părții libere
    // (pe telefon panoul e o foaie jos: punctul privit urcă în partea de sus)
    const panou = $('panou');
    const ingust = innerWidth <= 700;
    // în scenă mereu; pe hartă doar pe telefon sau în modul comemorativ (acolo locul momentului e în centru)
    const deschis = !panou.hidden && (camera.mod === 'scena' || ingust || regie.comemorativ);
    const tintaX = deschis && !ingust ? (panou.offsetWidth + 16) / 2 : 0;
    const tintaY = deschis && ingust ? (panou.offsetHeight + 8) / 2 : 0;
    if (Math.abs(tintaX - camera.decalajX) > 0.5 || Math.abs(tintaY - camera.decalajY) > 0.5) {
      const k = Math.min(dt * 3, 1);
      camera.decalajX += (tintaX - camera.decalajX) * k;
      camera.decalajY += (tintaY - camera.decalajY) * k;
      camera.aplica();
    }
    camera.actualizeaza(acum);
    regie.actualizeaza(dt, acum);
    // în scenă, clădirile dintre cameră și punctul privit (grupul din focus) devin translucide
    {
      const u = uniformeCladiri, cs = camera.s;
      u.uTinta.value.set(cs.x, cs.y + 1.6, cs.z);
      u.uRazaTinta.value = Math.min(Math.max(cs.dist * 0.16, 7), 45);
      const tinta = camera.mod === 'scena' ? 1 : 0;
      u.uTranslucid.value += (tinta - u.uTranslucid.value) * Math.min(dt * 2.5, 1);
    }
    renderer.setClearColor(regie.culoareFundal());
    renderer.render(scena, camera.cam);
    if (acum - ultimaEticheta > 60) {
      etichete.actualizeaza(camera.cam, camera.metriPePixel(), camera.mod);
      ultimaEticheta = acum;
    }
    requestAnimationFrame(bucla);
  };
  requestAnimationFrame(bucla);

  // pentru depanare în consolă
  Object.assign(window, { __t89: { camera, regie, date, formatData, formatOra, oameni, sunet, depanare } });
}

start().catch((e) => {
  console.error(e);
  const b = document.getElementById('intra') as HTMLButtonElement | null;
  if (b) b.textContent = `Eroare la încărcare: ${e.message ?? e}`;
});
