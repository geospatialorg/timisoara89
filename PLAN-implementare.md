# Timișoara, decembrie 1989 — plan de implementare

> Reconstituire cronologică, spațială și 3D a Revoluției de la Timișoara, în memoria celor uciși și răniți.
> Document de lucru · v0.3 · 16 decembrie 2026

---

## 0. Pe scurt

| | |
|---|---|
| **Ce construim** | O aplicație web: hartă 2D de ansamblu a Timișoarei din 1989 → la fiecare moment din cronologie apare o pată de sînge pe locul evenimentului → camera „zboară” și se înclină într-o scenă 3D reconstituită (clădiri, demonstranți, forțe de represiune, vehicule) → victimele sînt marcate în locul și la ora documentate. |
| **Motor** | Three.js (WebGL2), TypeScript, Vite. Un singur motor pentru 2D și 3D, ca trecerea dintre ele să fie continuă. |
| **Stil** | Monocrom gri; oameni din hașuri. Demonstranții tremură ușor (fragilitate), represiunea e brun-cazon, fixă și rigidă. Singura culoare saturată e roșul închis al sîngelui. |
| **Principiu** | Fiecare obiect din scenă (clădire, om, vehicul, victimă, oră) are cel puțin o sursă citată. Ce nu e documentat e marcat „aproximativ” sau nu apare. |
| **Date master** | GeoPackage în QGIS (continuăm `revolutie-timisoara.gpkg`) + registre CSV versionate în git. Aplicația primește doar exporturi generate. |

Calendar realist: aplicația 3D completă nu poate fi gata pentru 16–22 decembrie 2026. Propun o **versiune memorial 2D** publicabilă rapid (faza 1) și aplicația 3D pentru **decembrie 2027**. Detalii în §9.

---

## 1. Experiența utilizatorului

### 1.1 Fluxul principal
1. **Ecran de deschidere** — negru, un rînd de text: „Timișoara, 16–22 decembrie 1989”. Un avertisment discret despre conținut și opțiunea „mod comemorativ” (fără momentele de împușcare, doar nume și locuri).
2. **Harta de ansamblu (2D)** — Timișoara din 1989 vazută de sus: rețeaua de străzi, Bega, calea ferată, cvartalele, toponimia **din 1989** (Piața Operei, Piața 700, Bd. 23 August…). Aspect de hîrtie veche, gri. Un ceas/calendar discret (zi, oră).
3. **Timpul curge.** Cronologia avansează; evenimentele minore apar ca mici semne pe hartă. La un **moment-cheie**:
   - pe locul evenimentului apare **o pată de sînge** care se întinde lent pe hîrtie (1,5–2 s);
   - camera **zboară** spre pată, iar în ultima parte a zborului se înclină din vedere de sus în perspectivă (tranziție 2D → 3D fără tăietură);
   - harta se transformă în **scena 3D**: clădirile se ridică din amprente, apar oamenii.
4. **Scena 3D** — mulțimea, cordoanele, vehiculele, la ora documentată. Camera se mișcă lent, „documentar”, fără eroism cinematic.
5. **Momentul victimei** (§5.4) — o fracțiune de secundă încetinită, un mini-zoom, apoi numele apare efemer.
6. **Înapoi la hartă** — camera se ridică, scena se aplatizează la loc în hartă; pata rămîne ca urmă. La sfîrșitul zilei harta are toate petele acelei zile.
7. **Final** — lista completă a victimelor (§1.3).

### 1.2 Controale
- Bara de timp (16 dec. 14:00 → 22 dec. și după), salturi pe capitole (zile), redare/pauză, viteze ×1 / ×10 / ×60.
- Clic pe orice pată → zbor la acel loc și moment.
- Mod „explorare liberă” în scena 3D (orbită limitată, fără zbor liber prin clădiri).
- Panou „Surse” pentru fiecare scenă: de unde știm ce se vede aici.
- Comutatoare: mod comemorativ, mișcare redusă (accesibilitate), sunet.

### 1.3 Lista victimelor („Pomelnicul”)
Pagină separată, accesibilă oricînd: toți cei uciși, cu nume, vîrstă, profesie, data, locul (denumirea din 1989 și cea de azi), sursa. Clic pe un nume → harta zboară la locul lui. Pentru cei neidentificați, rînduri generice („Victimă neidentificată, 17 decembrie 1989, zona Catedralei”). Răniții: vezi §8.2 (protecția datelor).

---

## 2. Arhitectura tehnică

```
┌────────────────────────── QGIS + GeoPackage (master) ──────────────────────────┐
│ victime · evenimente · dispozitive · vehicule · cladiri_1989 · toponime_1989   │
│ zone · media (foto/audio) · surse                                               │
└──────────────┬──────────────────────────────────────────────────────────────────┘
               │  scripts/build-data  (Python + GDAL/ogr2ogr, rulat la fiecare modificare)
               ▼
   public/data/*.json  ·  *.fgb (FlatGeobuf)  ·  validare (fiecare rînd are sursă)
               │
               ▼
┌──────────────────────── Aplicația (Vite + TypeScript + Three.js) ──────────────┐
│ Timeline engine ─► Director (regia scenelor) ─► Camera rig (zbor, tilt, slow-mo) │
│        │                    │                                                  │
│        ▼                    ▼                                                  │
│  MapLayer (2D)        SceneLayer (3D): City · Crowd · Forces · Vehicles · FX    │
│        └──────── NPR pipeline: hașuri + contururi + grăunte + ceață ────────────┘
│ UI (HTML/CSS peste canvas): bară de timp, etichete nume, panou surse, pomelnic │
└────────────────────────────────────────────────────────────────────────────────┘
               │  modele: Blender → glTF (meshopt/Draco, KTX2) → public/models
```

### 2.1 Stiva
| Rol | Alegere | De ce |
|---|---|---|
| Randare | **three.js** (r17x+), WebGL2 | cerința ta; matur, control total pe shadere |
| Limbaj/build | TypeScript, Vite | rapid, tipuri pentru datele istorice |
| Post-procesare | `postprocessing` (pmndrs) + pase proprii | contur Sobel, hașuri, grăunte |
| Text 3D/etichete | `troika-three-text` | text SDF clar, diacritice, fade |
| Regia camerei | **Theatre.js** (editor vizual de secvențe) sau curbe proprii (CatmullRom + easing) | scenele-cheie se „filmează” vizual, apoi se salvează ca JSON |
| Geodezie | `proj4` | Stereo 70 (EPSG:3844) ↔ WGS84 |
| Geometrie | `earcut`, `three-mesh-bvh` | extrudare amprente, raycast rapid |
| Modele | Blender → glTF, `gltf-transform` (meshopt, KTX2) | modele mici, încărcare rapidă |
| Sunet | Web Audio API | ambianță, filtru „înfundat” la încetinire |
| Date | mediul conda **`geo-arm`** (GDAL 3.12, numpy, scipy, Pillow) | export din GeoPackage, validare, relief |

**Alternativă 2D** analizată: MapLibre pentru harta de ansamblu + strat custom Three.js. Respinsă pentru început: tranziția 2D→3D e mai fină cu un singur motor și o singură cameră, iar orașul din 1989 nu există în nicio sursă de tile-uri — trebuie oricum desenat din datele noastre.

### 2.2 Coordonate
- Tot ce e în GeoPackage rămîne în **Stereo 70 (EPSG:3844)** — e și sistemul în care lucrezi, și cel al ANCPI/cadastru.
- În aplicație: coordonate locale în metri, cu originea în Piața Operei (≈ 21.2257 E, 45.7538 N), ca să evităm erorile de precizie float32 ale GPU-ului. X = est, Z = sud, Y = înălțime.
- Zona acoperită: ~10 × 8 km (extentul actual al stratului `zone-interventie`). Scene 3D detaliate doar în zonele de evenimente; restul orașului rămîne 2D sau volume simple.

### 2.3 Structura proiectului
```
victime-revolutie/
  cercetare/            rapoarte, texte extrase din PDF, date brute (CSV)
  date/                 GeoPackage master + registre CSV curate (în git)
  modele/               fișiere .blend sursă (Git LFS)
  scripts/              build-data, validare, georeferențiere
  app/
    src/
      core/             timeline, director, camera-rig, loader
      map/              harta 2D (hîrtie, străzi, toponimie, pete)
      scene/            city, crowd, forces, vehicles, fx
      render/           shadere NPR (hașuri, contur, grăunte, ceață)
      ui/               bară de timp, etichete, pomelnic, surse
    public/data, public/models, public/audio
```

---

## 3. Datele istorice

### 3.1 Straturi (GeoPackage master)
Continuăm fișierul tău, cu schemă extinsă. Toate straturile au `sursa_ids` (legătură către registrul de surse) și `precizie_loc`.

| Strat | Geometrie | Cîmpuri esențiale |
|---|---|---|
| `victime` (unifică `victime_decedati` + `victime_raniti`) | punct | id, statut (decedat/rănit/maltratat/dispărut), nume, prenume, sex, vîrstă, profesie, data, ora, precizie_ora, zona, loc_1989, **precizie_loc** (exact / stradă / zonă / necunoscut), incinerat, circumstanțe, citat, surse, afișare_nume (da/nu/inițiale) |
| `evenimente` | punct/linie/poligon | id, data, ora_start, ora_sfarsit, tip, descriere, actori, nr_persoane, importanța (1–3), scena_3d (da/nu), surse |
| `dispozitive` | punct/linie (cordon = linie!) | id, data, ore, unitate, structură (MApN / Securitate / Miliție / USLA…), tip (cordon, baraj, pază), efectiv, a_deschis_focul, surse |
| `vehicule` | punct + orientare | id, dispozitiv_id, tip (TAB-71, TAB-77, tanc TR-77/T-55, autocamion, autospecială pompieri, ARO…), număr, ore, surse |
| `traiectorii` | linie | coloane de manifestanți și de trupe, cu ore pe vertex |
| `cladiri_1989` | poligon | id, osm_id, nume_1989, nume_azi, înălțime/nivele, status_1989 (confirmat / probabil / necunoscut / construit_după_1989), sursa_validării, model_iconic (cale glTF) |
| `toponime_1989` | punct/linie | denumire_1989, denumire_azi, tip, surse |
| `strazi_1989`, `ape`, `cale_ferata`, `tramvai_1989` | linie | pentru harta 2D |
| `media` | punct + direcție | foto/video/audio: autor, dată, oră, loc, **poziția și direcția camerei**, licență, permisiune, cale |
| `zone` | poligon | zonele tale de intervenție + zonele lui Bălan (folosite pentru plasarea aproximativă) |

### 3.2 Registrul de surse
- Fișier canonic: `date/surse.csv` (id, tip, autor, titlu, an, editură/URL, data accesării, licență, acces: liber/bibliotecă/cerere, folosit_la, note). Vezi `cercetare/00-registru-surse.md`.
- Recomandare: o bibliotecă **Zotero** (de grup, dacă lucrezi cu alții) sincronizată cu CSV-ul; fiecare citare din date folosește cheia Zotero.
- Regula de validare (scriptul de build): niciun rînd din straturile de mai sus nu trece fără cel puțin o sursă.

### 3.3 Stadiul datelor (16 decembrie 2026)

| Registru | Conținut | Starea |
|---|---|---|
| `cercetare/date/registru_victime.csv` | 335 rînduri = 476 persoane, 311 numite. **17–21 dec.: 73 decedați, 253 răniți, 49 maltratați. După 22 dec.: 22 decedați, 79 răniți.** 43 incinerați (39 identificați + 4 neidentificați). Totalurile lui Bălan se închid pe zile și zone. | extras automat, citate verificate; **necesită verificare umană** |
| `cercetare/date/victime_surse_online.csv`, `raniti_surse_online.csv` | lista Marius Mioc: 113 decedați (89 în Timișoara), 372 răniți | pentru reconciliere; 252 de nume concordă, 48 au variante, 11 apar doar la Bălan |
| `cercetare/date/cronologie.csv` | 214 evenimente (15–26 dec.), 40 de momente-cheie | citate verificate (211/214) |
| `cercetare/date/dispozitive_forte.csv` | 189 dispozitive (148 MApN, 27 Miliție, restul MI/pompieri/gărzi) | citate verificate (187/189) |
| `cercetare/date/toponimie_1989_azi.csv` | 219 denumiri 1989 → azi, cu actul de redenumire | cîteva „de verificat” |
| `cercetare/date/gistm_*`, `tm89tour_*`, `memorial_*` | mărturii, arestări, puncte foto, monumente, legende foto | doar metadate; utilizarea cere permisiune |
| `cercetare/date/meteo_…csv` | vremea oră cu oră 16–22 dec. | gata |
| `cercetare/date/surse.csv` | 49 de surse | canonic; Markdown generat cu `scripts/genereaza_registru_surse.py` |

Lacune cunoscute: 117 răniți nenumiți la Bălan (mulți apar pe nume la Mioc, dar nu pot fi legați sigur de un loc); ~100 de victime numite cu loc doar la nivel de zonă; 16 răniți de după 22 dec. lipsesc din textul lui Bălan; cronologiile zilnice ale Memorialului nu sînt încă integrate.

### 3.4 Fluxul de lucru cu datele
1. Extragere din surse (texte PDF → CSV) — **început**: registrul victimelor (Bălan 2011 + Constantinescu 2009 + Rechizitoriu 2019) și cronologia + dispozitivele, în `cercetare/date/`.
2. Verificare umană (tu): fiecare rînd citit cu sursa alături. Marcaj `verificat_de`, `data_verificării`.
3. Georeferențiere în QGIS: punct exact unde textul o permite; altfel poligonul zonei.
4. Build → JSON pentru aplicație.

---

## 4. Orașul din 1989

### 4.1 Strategia „scădere, nu adunare”
OSM-ul de azi e punctul de plecare, dar orice element trebuie **dovedit ca existent în 1989**:
1. Importăm din OSM clădirile, străzile, Bega, calea ferată din zona de lucru (Overpass → GeoPackage).
2. Marcăm automat ca suspecte clădirile cu `start_date ≥ 1990`, cele cu nume de mall/bancă/hotel nou, și cele din zonele cunoscute ca transformate (ex.: Iulius Mall pe locul stației de emițătoare radio).
3. **Comparăm vizual** cu sursele vechi georeferențiate — vezi `cercetare/02-harti-istorice-toponimie.md`:
   - **baza principală: harta topografică DTM 1:25 000, ediția 1991** (foile L-34-079-C-b, C-d, D-a, D-c), gratuită, CC BY-SA 4.0, GeoTIFF deja în Stereo 70 (trebuie doar atribuit CRS-ul: `gdal_edit.py -a_srs EPSG:3844`). Conținutul e de la sfîrșitul anilor '80: blocurile de pe Circumvalațiunii apar „în construcție”, antena radio pe locul Iulius Mall, bucla de tramvai în jurul Cetății;
   - imagini satelitare declasificate KH-9 Hexagon (1971–1984, USGS, gratuite, cu cont) pentru detaliu;
   - de cerut: planul IPROTIM 1:2 000 (1978–80), harta CMO-25 din 1980 (Colecția Opriș), aerofotograme ANCPI/OCPI, plan sovietic 1:10 000 (comercial).
4. Fiecare clădire primește `status_1989`. În aplicație intră doar `confirmat` și `probabil`; `probabil` e randată identic, dar raportată în panoul de surse.
   - **Implementat** (`scripts/oras1989/construieste_oras.py` → `date/oras1989.gpkg`, strat `cladiri_1989`):
     - **geometria** vine din Overture (release 2026-11-18): 79 229 de clădiri, dintre care 54 193 din OSM, 21 430 detectate automat de Microsoft și 3 606 de la Esri. **Nu folosim nicio clădire extrasă din DEM.**
     - **tag-urile** vin din OSM (Geofabrik, 16 dec. 2026).
     - **filtrul automat** combină anul de construcție din OSM, numele și tipul (mall-uri, lanțuri comerciale, benzinării) și **WSF Evolution** (DLR, Landsat 30 m). WSF dă anul în care fiecare pixel apare construit, între 1985 și 2015, deci aproximativ ce exista în 1989.
     - **rezultat:** 43 072 `probabil`, 20 455 `necunoscut`, 15 617 `suspect_modern`, 85 `construit_dupa_1989`; fiecare are câmpul `motiv_status`.
     - **limita:** WSF nu vede clădirile noi ridicate pe terenuri deja construite în 1989 (ex. ISHO pe o fostă platformă industrială). Pe acestea le prinde doar numele sau verificarea pe **KH-9** (o ortorectifici tu) și pe DTM 1991. Cîmpurile `verificat_de` și `sursa_validarii` sînt goale, pentru lucrul în QGIS.
     - **în aplicație:** `?verificare` în URL colorează clădirile după status. Implicit se văd `probabil`, `necunoscut` și `confirmat`; `suspect_modern` și `construit_dupa_1989` sînt ascunse.
   - **Înălțimile** vin din OSM (`height`, `building:levels`), apoi din Overture, apoi dintr-o estimare după tip și arie. Sursa e notată în `inaltime_sursa`. Nu folosim DSM-ul.
   - **Străzile** (`strazi_1989`) au același filtru WSF și denumirea din 1989 (`nume_1989`, din tabelul de toponimie). Căile ferate dezafectate de azi sînt păstrate, pentru că probabil erau în funcțiune în 1989.
5. Clădiri dispărute între timp (demolate) se desenează manual după sursele vechi.

### 4.1a Relieful
Topografia nu s-a schimbat din 1989, deci folosim un model actual: **Copernicus DEM GLO-30** (S211), subset din COG-ul geo-spatial.org. Scriptul e `scripts/dem/pregateste_dem.py`; îl rulezi din nou cu `/opt/anaconda3/envs/geo-arm/bin/python -I scripts/dem/pregateste_dem.py`.
- **Problema:** GLO-30 e un **DSM**, adică are clădirile și pădurile din 2011–2015. Timișoara e atît de plată (83–103 m) încît blocurile, de 10–30 m, ar fi mai înalte decît tot relieful orașului.
- **Soluția:** derivăm un „teren aproximativ” în trei pași:
  - o percentilă joasă pe o fereastră de ~425 m;
  - plafonarea la +3 m peste minimul pe ~2 km, care scoate Pădurea Verde;
  - o netezire.
  
  Rămîn paleoalbiile Begăi și Timișului, singurul relief vizibil, plus cîteva artefacte de 1–2 m în zonele cu construcții dense.
- **Fișiere:**
  - `date/dem/copdem30_timisoara_3844_25m_{dsm,teren,ndsm_control}.tif`: Stereo 70, 25 m, 14,7 × 13,5 km;
  - `app/public/data/teren/teren_25m.png` + `.json`: heightmap pe 16 biți cu metadate în coordonate locale. Opera e la 89,2 m.
- **În aplicație:** Y = altitudine − 89,2 m, fără exagerare. Sub străzi și piețe, terenul se aplatizează local după amprentele din `strazi_1989`, ca oamenii și vehiculele să stea pe sol. Pe harta 2D putem folosi un hillshade foarte discret (×10), ca textură de hîrtie.
- **De verificat pe DTM 1991:**
  - cele 3–4 gropi pătrate de 2–3 m (lacuri sau balastiere, aplatizate de Copernicus la nivelul apei, de ex. la 45.7347 N 21.1952 E și 45.7096 N 21.2162 E). Unele pot fi săpate după 1989; dacă nu apar pe harta din 1991, le umplem;
  - malurile și digurile Begăi, rambleele căii ferate.
- **Folosire secundară:** nDSM-ul (DSM − teren) dă înălțimea clădirilor de azi. E un indiciu bun pentru nivelul L1 al clădirilor care **existau în 1989** (`status_1989` confirmat), dar nu e o dovadă: unele au fost supraetajate sau mansardate.

### 4.2 Niveluri de detaliu
| Nivel | Ce | Cum |
|---|---|---|
| L0 | tot orașul pe harta 2D | amprente plate, gri pe hîrtie |
| L1 | blocuri de fundal în scenele 3D | extrudare amprentă × înălțime (nivele × 2,9 m), acoperiș plat sau în două ape după tip |
| L2 | clădiri de lîngă evenimente | extrudare + ferestre/cornișe procedurale (shader), parter diferențiat |
| L3 | **clădiri iconice** | modelate în Blender după fotografii |

### 4.3 Clădirile iconice (L3) — prima listă
Opera (Teatrul Național), Catedrala Mitropolitană, Comitetul județean PCR (Palatul Administrativ, azi Prefectura/CJ), Comitetul municipal PCR (Primăria), Hotel Continental, Casa Armatei, Spitalul Militar, Comenduirea Garnizoanei (Piața Libertății), Biserica reformată și casa parohială din str. Timotei Cipariu, clădirile din Piața Operei (Palatul Lloyd, Löffler, Weiss, Hotel Timișoara…), Spitalul Județean, Inspectoratul județean MI, Podul Decebal, Podul Traian (Maria), fabricile de pe Calea Buziașului (AEM, Electrotimiș), Hotelul Nord/Gara de Nord.

Metoda pentru fiecare:
- amprentă și înălțime din OSM (+ eventual `building:levels`, `height`);
- 3–10 fotografii din epocă și de azi; **camera-matching** cu fSpy → Blender pentru proporțiile fațadei;
- model „low-poly cu detalii pictate”: volumul exact, cornișe și ferestre ca geometrie doar unde se văd de aproape;
- verificare cu fotografiile din 1989 (fotografia suprapusă în Three.js la poziția camerei originale — „fotografia fantomă”, §5.6);
- export glTF ≤ 300–800 KB per clădire.

### 4.4 Aspect, vreme, lumină (din date NOAA, sursa S380–S382)
Clădiri gri, mate, fără texturi fotografice. Iluminat public slab, ferestre aproape toate stinse (economia de energie a anilor '80 — de verificat în mărturii). Seara, lumina vine din felinare, faruri, incendii (Piața Operei, 17 dec.).

Contrar imaginii obișnuite de „iarnă”, **decembrie 1989 a fost neobișnuit de cald la Timișoara și fără zăpadă**. Fiecare scenă primește vremea reală a orei ei:

| Zi | Atmosfera de randat |
|---|---|
| 16 dec. | după-amiază blîndă (~17 °C), seara senină |
| 17 dec. | ziua noros; **seara caldă (~16 °C), cer acoperit, uscat**; Piața Libertății 16:15–16:30 încă la lumina zilei, Catedrala (19:10) și Podul Decebal (19:50) pe întuneric complet |
| noaptea 17/18 | ploaie, furtună cu fulgere ~04:00 → asfalt ud pe 18 dimineața |
| 18 dec. | seara prima pîclă (vizibilitate 6–8 km) |
| 19 dec. | gri, cald, ploaie slabă din noapte |
| 20–22 dec. | seri senine și reci (3–5 °C), mulțimea din Piața Operei |
| 23–26 dec. | mai rece; ceață pe 26 |

Apus **16:51**, sfîrșitul crepusculului civil 17:26 (ora României). Luna (79% pe 17 dec.) acoperită de nori → neglijabilă.

> De confirmat cu mărturiile (temperaturile de 15–18 °C par surprinzătoare, dar vin din observațiile orare ale stației aeroportului).

---

## 5. Randarea artistică (NPR)

### 5.1 Pipeline
1. Pas de geometrie → buffer de culoare-ton (luminozitate), normală, adîncime, **ID de categorie** (clădire / demonstrant / forță / vehicul / sol).
2. **Hașuri** — *Tonal Art Maps* (Praun et al., 2001): 4–6 texturi de hașuri cu densitate crescătoare, alese după tonul fiecărui pixel. Pentru clădiri: hașuri ancorate în obiect (nu „curg” cînd se mișcă camera).
3. **Contur** — detecție de margini pe normală+adîncime (Sobel), linie de ~1 px, gri închis.
4. **Grăunte** de film și vignetare ușoară, desaturare totală, excepție: roșul sîngelui.
5. Ceață de distanță către gri-alb (atmosferă + ascunde limitele scenei).

### 5.2 Oamenii — demonstranți
- Siluete umane low-poly (≈ 300–600 triunghiuri), **instanțiate** (`InstancedMesh`): țintă 5 000–15 000 de oameni pe scenă la 60 fps pe un laptop obișnuit.
- Animații (mers, stat, alergat, căzut, braț ridicat) **coapte în textură** (Vertex Animation Textures) → toată animația se face pe GPU. Siluete și animații CC0 (ex. Quaternius) sau făcute de noi; fără personaje recognoscibile.
- **Hașuri tremurate**: modelul de hașuri al fiecărui om se decalează în trepte (8–12 ori pe secundă, ca liniile „boiling” din animația desenată), cu fază diferită pentru fiecare persoană. Efectul: oamenii par desenați din nou în fiecare clipă, fragili, ca și cum ar putea dispărea.
- Gri deschis–mediu, ușor diferite între ele (haine de iarnă: paltoane, căciuli — variații de siluetă).
- Comportament: mulțimea urmează un **flow-field** pe rețeaua de străzi (spre punctul-țintă al marșului), cu evitare simplă între vecini; densitatea și numărul din surse (ex. „mii de manifestanți” → interval stabilit și documentat).

### 5.3 Forțele de represiune
- Aceleași tehnici, alt **caracter**: brun-cazon (paletă propusă: `#4f4632`, `#5e5339`, `#6b5d3f`, `#3e3727`), hașuri dese, paralele, **fără tremur** — fixe, mecanice.
- Formații rigide: cordonul e o linie din stratul `dispozitive` pe care soldații sînt așezați la intervale regulate, cu orientarea spre mulțime. Echipament distinct unde sursele o spun (căști albe, scuturi, căști kaki).
- Diferențiere subtilă între structuri (MApN / Securitate / Miliție / USLA) doar prin siluetă și echipament, nu prin culori stridente.

### 5.4 Momentul victimei
Durata totală ≈ 3–5 s; reținut, fără spectacol:
1. Timpul încetinește la ~10% (rampa 0,3 s); sunetul se înfundă (filtru trece-jos), rămîne doar un ton grav.
2. Camera face un **mini-zoom** lent (5–10% din distanță) spre persoană; restul scenei se desaturează și se estompează puțin.
3. **Tremurul hașurilor persoanei se oprește.** Hașurile ei încremenesc, apoi se rarefiază încet, ca un desen care se șterge. Pe sol, o pată mică, roșu închis — ecoul petei de pe hartă. Fără stropi, fără proiectil vizibil, fără detalii anatomice.
4. Numele apare efemer, lîngă persoană (nu peste ea):
   **Nume Prenume**
   *23 de ani · muncitor*
   *17 decembrie 1989, Piața Operei*
   Tipografie serif subțire, alb-ivoriu, fade-in 1,2 s, rămîne 4–5 s, fade-out 2 s.
   Fără nume cunoscut: „*Victimă neidentificată · 17 decembrie 1989*”.
5. Timpul revine la normal. Pentru răniți: aceeași încetinire, mai scurtă, persoana nu dispare; textul afișat conform §8.2.

Mod comemorativ: pașii 1–3 lipsesc; locul se marchează doar cu pata și cu numele.

### 5.5 Pata de sînge (harta 2D)
- Shader pe planul hărții: formă generată din zgomot (SDF + fbm), care crește organic, cu margini absorbite în „hîrtie” și ușor mai întunecate la contur (ca o pată reală de lichid).
- Roșu închis, desaturat (≈ `#5a0f0f` → `#3a0808` la uscare).
- Dimensiune proporțională cu numărul de victime de la acel eveniment (logaritmic, ca să nu domine).

### 5.6 Fotografia fantomă
Candidații imediați: cele **58 de fotografii Urbán Tamás** (Fortepan, CC BY-SA 3.0, pe Wikimedia Commons) — singurul set din 1989 pe care îl putem folosi direct, cu atribuire. Restul (Duma/Agerpres, Memorial, GISTM, Regea, Turak, Kerpenisan) doar cu permisiune.
Pentru fotografiile din 1989 a căror poziție și direcție o putem determina: în scena 3D apare un dreptunghi semitransparent la poziția aparatului; dacă utilizatorul îl alege, camera se aliniază exact cu cea a fotografului și fotografia se suprapune peste reconstituire. E și instrumentul nostru de verificare a fidelității.

### 5.7 Vehicule
Modele low-poly, același stil hașurat brun-cazon, fără tremur. Plasate doar unde dispozitivele le menționează; număr și orientare din surse; marcate „aproximativ” cînd sursa spune doar zona. Ce e atestat pînă acum (detalii și surse în `cercetare/03-…md` §5.2):

| Vehicul | Atestare | Unde |
|---|---|---|
| tanc **T-55** (sau TR-77 — de verificat pe fotografii: TR-77 are 6 role, T-55 are 5) | fotografiile Urbán Tamás (Fortepan, CC BY-SA); „tancuri” în cronologii | fața Operei (20–25 dec.); 17 dec.: Podul Decebal, Magazinul Bega, Piața Libertății, Piața Traian, Calea Girocului |
| **TAB-71** (aspect de BTR-60PB) | foto Piața Libertății; „7 TAB-uri UM 01185”, „12 TAB-uri de la Buziaș” | CJ PCR, Consiliul municipal, Complexul studențesc, Podul Decebal |
| blindat pe șenile (identificat de Fortepan ca BTR-50PU — de confirmat) | foto | Calea Aradului, Calea A. I. Cuza |
| camioane **DAC**, **ARO** | cronologia Memorialului | CJ PCR (3 camioane incendiate), Sala Olimpia |
| mașini de pompieri cu **tun de apă** | cronologii + fotografia ta | CJ PCR, Piața Maria, Regionala CFR (16–17 dec.) |
| **autoizoterma 21-TM-2701** + Dacia 1310 albă | Operațiunea Trandafirul | morga Spitalului Județean, noaptea 18/19 dec. — scenă separată, fără oameni vii, doar drumul camionului pe hartă |
| autodube ale Miliției, microbuz alb cu civili înarmați | cronologia Memorialului | lîngă Consulatul sîrbesc; Calea Buziașului |

**Neatestate** pentru Timișoara (nu le modelăm pînă nu apar în surse): ABI, MLVM, TR-580, TAB-77.

### 5.8 Uniforme (atestate)
- Trupele de intervenție MI (Securitate/Grăniceri), 16–17 dec.: **salopete, căști albe, bastoane, scuturi**.
- MApN: uniformă **kaki**, cască, manta de iarnă (de verificat pe fotografiile Urbán Tamás).
- Securitatea: și **în civil** (geci de piele) — în scenă se văd ca demonstranți, dar fără tremur și în nuanța brună: o prezență neliniștitoare în mulțime.
- Miliția: uniforma de miliție (culoarea de verificat pe fotografii).

---

## 6. Plasarea victimelor

| `precizie_loc` | Plasare |
|---|---|
| `exact` | punctul georeferențiat de tine (ex. str. Perlei — Nicolae Simicin) |
| `strada` | pe segmentul de stradă indicat, la poziție determinată de id (același loc la fiecare rulare) |
| `zona` | aleator **determinist** (seed = id-ul victimei) în poligonul zonei din Bălan, doar pe spațiu public (stradă/trotuar/piață), cu distanță minimă între victime |
| `necunoscut` | nu apare în scenă; apare în pomelnic, cu mențiunea „loc necunoscut” |

Ora: din sursă dacă există; altfel ora documentată a deschiderii focului în acea zonă, cu decalaje mici determinist. În panoul de surse, fiecare victimă plasată aproximativ are mențiunea „loc și oră aproximative, în zona documentată”.

Nicio victimă nu e plasată mai precis decît o permit sursele.

---

## 7. Cronologia ca regie

- Sursa principală a orelor: **cronologiile zilnice ale Memorialului Revoluției (15–25 dec., minut cu minut, cu trimiteri la dosare)** — PDF-uri gratuite; de extras integral (S320). Completate cu Constantinescu 2009, Bălan 2011, Rechizitoriul 2019.
- Straturi suplimentare din reMIND MAPPING ’89 (GISTM, cu permisiune): 437 de arestări pe 93 de locații, pe zile și ore; 48 de mărturii geolocalizate; 91 de locuri de interviu.
- `evenimente` + `dispozitive` + `victime` → un singur **timeline** (ore reale, 16 dec. 14:00 → 31 dec.).
- **Director**-ul decide ce se vede: harta în mod normal; scenele 3D doar pentru evenimentele cu `importanța = 1` (40 de candidați în `cronologie.csv`, de redus la 15–20 de scene).

### 7.1 Scene-cheie propuse (prima selecție, din `cercetare/05-cronologie-note.md`)

| # | Data, ora | Loc (1989) | Moment |
|---|---|---|---|
| 1 | 16 dec., 17:30 | Piața Maria | tramvaiul oprit; mulțimea în jurul casei parohiale a pastorului Tőkés |
| 2 | 16 dec., 20:50 | CJ PCR (Palatul Administrativ) | stemele scoase de pe clădire; tunuri de apă |
| 3 | 17 dec., 10:30 | traseul defilării | coloanele de tehnică militară care traversează orașul |
| 4 | 17 dec., 14:25–15:00 | Podul Decebal → CJ PCR | tancurile; asaltul asupra sediului județenei |
| 5 | 17 dec., ~16:15–17:00 | Piața Libertății | primele focuri, încă la lumina zilei |
| 6 | 17 dec., 18:35 | Calea Girocului | cele 5 tancuri oprite cu troleibuze |
| 7 | 17 dec., 19:00–21:30 | Piața Operei → Catedrala | focul asupra mulțimii; cele 12 victime de la Catedrală |
| 8 | 17 dec., 19:00–19:50 | Podul Decebal | victimele de la pod; Rozalia Popescu |
| 9 | 17 dec., seara | Calea Lipovei, Calea Aradului, Calea Buziașului, Calea Șagului | focurile din cartiere (montaj de scene scurte) |
| 10 | 18 dec., 16:30–18:00 | treptele Catedralei | lumînările; focul asupra celor care se rugau |
| 11 | 18/19 dec., noaptea | morga Spitalului Județean → drumul spre București | Operațiunea Trandafirul: fără oameni vii; doar autoizoterma pe hartă și cele 43 de nume |
| 12 | 19 dec. | ELBA | greva; Gușă apostrofat; „Armata e cu noi!” |
| 13 | 20 dec., 11:20 | bd. Victoria × str. Onești | TAB-urile în calea coloanelor de muncitori |
| 14 | 20 dec., 13:20 | Piața Operei | sute de mii de oameni; „primul oraș liber de comunism” |
| 15 | 21 dec. | Gara de Nord | trenurile cu muncitori aduși din Oltenia |
| 16 | 22 dec. | Piața Operei | clopotele; fuga lui Ceaușescu |
| 17 | 22 dec., 19:30 | sub podul de cale ferată | camionul cu parașutiști ciuruit |
| 18 | 23 dec. | cazarma Oituz | focurile de după 22 decembrie |

Surse divergente de clarificat înainte de regie: ora focului la Operă (18:10 vs. 19:00), data izotermei (17/18 vs. 18/19), unitatea tancurilor de la Podul Decebal (UM 01185 vs. 01115), 40 vs. 43 de trupuri incinerate.
- Fiecare scenă-cheie are un fișier de regie (Theatre.js / JSON): drumul camerei, momentul fiecărei victime, ce oameni/vehicule se încarcă.
- Timpul în scenă: comprimat (ex. 30 min reale → 2–3 min de vizionare), dar ordinea și orele afișate sînt cele reale.

---

## 8. Etică, drepturi, date personale

### 8.1 Ton
Comemorare, nu reconstituire de acțiune. Fără coloană sonoră dramatică, fără efecte de armă, fără camera „în spatele trăgătorului”. Perspectiva e mereu la nivelul străzii, din partea oamenilor.

### 8.2 Date personale (important)
- Numele celor decedați sînt publice (cărți, monumente, Cimitirul Eroilor) și nu intră sub GDPR. Le afișăm cu respect.
- **Răniții sînt, în mare parte, oameni în viață** → nume = date cu caracter personal (GDPR, art. 9 dacă implică sănătatea). Propunere: implicit **fără nume** pentru răniți („rănit · 34 de ani · muncitor”), cu nume doar pentru cei care au consimțit sau care au vorbit public, în nume propriu, despre rănirea lor.
- Formular/adresa de e-mail pentru corecturi și retrageri.
- Contact cu **Asociația Memorialul Revoluției** și cu asociațiile de răniți/urmași, înainte de lansare.

### 8.3 Drepturi asupra materialelor
Fotografiile și mărturiile audio au autori. Fiecare intră în aplicație doar cu licență sau permisiune scrisă, notate în `media.licență` și `media.permisiune`. Pînă atunci, în aplicație apar doar ca trimitere (link) în panoul de surse.

### 8.4 Urmărire
Google Analytics (gtag G-68DEKWGBTM), la cererea autorului, fără banner de consimțămînt (decizia din 16.12.2026). Găzduire statică.

---

## 9. Etape

| Fază | Ce | Rezultat | Durată orientativă |
|---|---|---|---|
| **0. Fundație** (acum) | inventar, cercetare surse, registre victime/cronologie/surse, relief (Copernicus), plan | acest document + `cercetare/` | gata, iterativ |
| **1. Memorial 2D** | harta 1989 (străzi, toponimie din 1989, Bega), cronologie, pete de sînge, pomelnic, panou surse | **site publicabil** — o formă minimă poate fi gata pînă pe 22 dec. 2026, dar numai după ce verifici tu cel puțin rîndurile cu decedații (95) din registru | 1–3 săpt. |
| **2. Verificarea datelor** | validarea registrului de victime pe surse, georeferențierea hărților vechi, `cladiri_1989` | date curate | 1–3 luni (cea mai migăloasă parte) |
| **3. Prototip vizual 3D** | o singură scenă (Catedrala, 17 dec. seara): clădiri L1, Catedrala+Opera L3, mulțime hașurată, cordon, TAB, momentul victimei | decizia de stil (validăm hașurile, tremurul, culorile) | 4–6 săpt. |
| **4. Tranziția 2D ↔ 3D** | zborul, tilt-ul, apariția clădirilor din amprente | fluxul complet pe o scenă | 2–3 săpt. |
| **5. Scenele-cheie** | celelalte 12–20 de scene; clădiri iconice; vehicule | aplicația completă | 4–6 luni |
| **6. Revizuire** | istorici, Memorialul Revoluției, familii; testare pe dispozitive; accesibilitate | ajustări | 1–2 luni |
| **7. Lansare** | 16 decembrie 2027 | | |

### 9.1 Prototipul vizual (faza 3) — întrebări la care răspunde
- Hașurile: siluete 3D instanțiate cu shader de hașuri **sau** sprite-uri desenate cu linii procedurale (mai „desenat de mînă”, mai ieftin)? Facem ambele variante pe aceeași scenă și alegem.
- Cîți oameni putem afișa fluid pe hardware-ul țintă.
- Cît de mult tremur exprimă fragilitate fără să obosească privirea.

---

## 9.2 Stadiul implementării (16 decembrie 2026)
Aplicația e în `app/`: Vite, TypeScript, Three.js 0.187. Pornește cu `npm --prefix app run dev`, apoi deschizi http://127.0.0.1:5189. Datele se generează așa:
- `scripts/dem/pregateste_dem.py`: relieful;
- `scripts/oras1989/construieste_oras.py`: clădiri, străzi, ape, verdeață, căi ferate și etichetele din 1989, ca pachete binare în `app/public/data/oras/`;
- `scripts/build_app_data.py`: cronologia, victimele, sursele și clădirile iconice → `app/public/data/istorie.json`, `iconice_app.json`.

Ce merge:
- **Harta** „pe hîrtie”, cu Bega hașurată, străzi, piețe, verdeață și denumirile din 1989.
- **Bara de timp**, cu zilele și evenimentele (momentele-cheie în roșu), plus redare ×60, ×600 și ×3600.
- **Petele de sînge** (shader), cu o dimensiune minimă pe ecran.
- **Zborul cu înclinare**, în care clădirile cresc din amprente, cu hașuri ancorate în pereți. Noaptea și ceața depind de ora reală (apus 16:51).
- **Volumele iconice**, generate din specificația documentată.
- **Numele efemere**, pomelnicul (doar decedații; răniții fără nume) și panoul de surse.
- **Mod comemorativ** (fără zboruri 3D, doar pete și nume) și **mișcare redusă**.

Integrat după cercetare:
- **Gazetar:** `scripts/gazetar/`, `cercetare/07-gazetar-note.md`. Din registre au primit coordonate 177/214 evenimente, 157/189 dispozitive și 322/335 victime.
  - Precizia la victime: 122 exact, 94 stradă, 106 zonă.
  - Cele 200 de victime cu loc aproximativ sînt plasate determinist pe spațiu public din 1989 (§6).
  - Legătura dintre decedați și momentele-cheie e derivată automat (loc + oră): 40 de decedați în 8 momente. E marcată „de verificat”.
- **Clădiri iconice:** 30, documentate în `cercetare/06-cladiri-iconice.md` și `cercetare/date/cladiri_iconice.json` (surse S401–S438). Doar volumetric: 80 de corpuri, 11 turnuri, 2 poduri; cele mai multe dimensiuni sînt estimate.
- **Prototipul de stil pentru oameni** (`?demo` în URL): o scenă demonstrativă, nu o reconstituire.
  - demonstranții: gri, cu hașuri în spațiul ecranului redesenate la ~10 Hz;
  - forțele: brun-cazon, cu hașuri fixe; trupele MI au căști albe;
  - cîțiva securiști în civil, bruni, în mulțime.

- **Mulțimi și dispozitive din date** (`app/src/scene/reconstituire.ts`, `spatiuPublic.ts`, `vehicule.ts`). La fiecare scenă:
  - se iau dispozitivele active la ora evenimentului pe o rază de 600 m: 157 au loc și oră; cele fără oră sînt arătate toată ziua, marcat;
  - efectivul și vehiculele sînt extrase din text (de ex. „2 plutoane” → 60, „12 TAB”); cînd lipsesc, se presupune o valoare și e semnalat;
  - formațiile sînt generice: cordon de-a latul străzii, baraj cu vehicule, pază lipită de clădire, coloană pe axa străzii, patrule;
  - mulțimea ia numărul din cronologie: „mii” → 2000, lipsă → 300 (estimat); relatările despre aceeași adunare nu se adună;
  - totul e așezat doar pe spațiul public din 1989 (străzi, piețe, zone verzi, fără clădiri și ape), rasterizat la 1 m.
  - Panoul „În scenă” arată, pentru fiecare dispozitiv, unitatea, efectivul, vehiculele, sursa și ce e estimat.

- **Momentul victimei** (`Regie.momentVictima`): pentru fiecare decedat legat de scenă, în ordinea orei:
  - camera se apropie încet de figura lui (~36 m), deasupra spațiului liber, iar timpul scenei încetinește la ~0,22;
  - pata lui (mică, ~1,3 m) se întinde abia acum;
  - hașura figurii încetează să tremure și figura se estompează pînă la un contur palid. Nu cade, nu e nimic spectaculos.
  - După o pauză, apar numele, vîrsta, profesia, data și locul, apoi camera revine la vederea scenei.
  - Cu mișcare redusă: fără apropiere și fără încetinire, doar estomparea și numele.
  - „Înapoi la hartă” oprește secvența curat.

- **Orele dispozitivelor:** `cercetare/date/dispozitive_ore.csv` dă intervale pentru cele 96 de dispozitive fără oră.
  - Fiecare rînd are o precizie: `sursa` (14, perioada e în text), `reper` (74, ancorat într-un moment din cronologie, cu id-ul lui) sau `presupus` (8, cu regula scrisă).
  - Reperele principale:
    - noaptea 16/17: patrulele ies la 21:30–22:00 (C021, C022) și sînt retrase la 05:00 (C037);
    - 17 dec.: degajarea CJPCR la 15:30 (C055); tancurile ies la 14:25 (C051) și intră în cazarmă la 00:43 (C121);
    - 18 dec.: dispozitivele fixe de la 05:00 (C125), dispozitivele MI D1–D8 de la 04:00 (C124);
    - 19 dec.: forțele sînt reduse la 01:00 (C140);
    - 20 dec.: retragerea în cazărmi la 13:55 (C167).
  - Pazele de după 22 dec. au perioade de mai multe zile, luate din Bălan.
  - În panou: intervalul, precizia și (la hover) metoda.

- **Cadrul scenelor (16 dec. 2026):** camera se apropie cît să cuprindă majoritatea figurilor (150–240 m).
  - Stă de partea mulțimii; dacă mulțimea e strînsă pe punct, de partea forțelor.
  - Pe străzile înguste (sub 45 m) privește de-a lungul străzii, de mai sus.
  - Cu panoul deschis, punctul privit rămîne în mijlocul părții libere a ecranului.
- **Treptele Catedralei:** „treptele / fața Catedralei” și „Catedrala Mitropolitană (trepte)” cad acum pe punctul treptelor (fațada de nord, la 6 m în fața zidului). S-au mutat V222 (Nemțoc) și C130.
- **Turla Catedralei:** `inaltime_corp_m` din `cladiri_iconice.json` e absolută. Build-ul o folosea ca relativă, iar turla ajungea la ~150 m; acum are 83,7 m.
- **Pauză:** ▶/❚❚ și bara de spațiu opresc și scenele în curs: ceasul scenei, zborurile camerei, așteptările regiei.
- **Saltul între momente:** butoanele |◀ și ▶| (sau tastele ← →) duc direct la momentul anterior sau următor care are scenă. Sînt cele 36 de linii roșii de pe bară, între 16 dec., 14:00 și 26 dec.
  - Dintr-o scenă deschisă, saltul trece prin hartă și apoi deschide scena nouă.
  - Cît timp camera zboară spre o scenă, un nou salt e ignorat.
  - Lista victimelor se numește acum „Cei căzuți” (fostul „Pomelnic”).
- **Pete doar unde sînt victime (`cuVictime` în `date.ts`):** un moment are pată de sînge doar dacă are decedați legați de el sau dacă textul cronologiei pomenește morți ori răniți.
  - Nu contează „cadavrele” de la morgă.
  - Pe 16 decembrie nu e nicio pată.
  - Momentele fără victime au un reper de cerneală (un cerc subțire), care dispare în scenă.
- **Nicio figură sub o clădire:**
  - Masca spațiului public scoate clădirile cu o margine de ~0,6 m, plus corpurile și turnurile iconice.
  - Oamenii se pun doar dacă un disc de 0,4 m în jurul lor e liber.
  - Un vehicul se pune doar dacă încape întreg (dreptunghiul L×W). Altfel se caută cel mai apropiat loc în care încape (≤ 40 m), aliniat cu strada. Dacă nu găsește, vehiculul nu apare, iar panoul spune cîte au încăput.
  - La final, ce a rămas totuși pe o clădire iese din scenă.
  - Verificat pe toate cele 36 de scene: 59.828 de figuri și 149 de vehicule, 0 pe clădiri; 3 din 152 de vehicule documentate n-au încăput.
  - Vehiculele cordoanelor (ex. 4 TAB UM 01121) nu erau puse deloc; acum stau în șir în spatele cordonului.
- **Corectat:** după scoaterea martorului V153, plasarea aproximativă a victimelor se decalase cu un rînd (ex. Savu, mort la aeroport, ajunsese lîngă Operă). Acum potrivirea se face după id.
- **Versiunea pentru telefon și tabletă:**
  - Comenzile intră într-un „Meniu” sub 1000 px. Sub 700 px panoul devine o foaie jos: în scene se deschide restrîns (titlul și începutul) și se extinde la atingere; Contact, Implementare, Surse și Cronologie se deschid înalte.
  - Bara de timp are două rînduri pe telefon, iar zilele apar doar cu numărul.
  - Telefonul ținut orizontal și tableta au reguli proprii (comenzile pe un rînd, semnul de sfîrșit la stînga panoului).
  - Gesturi tactile (`camera.ts`): un deget trage harta sau rotește scena; două degete mută, apropie (ciupire) și rotesc. Ctrl+rotiță e ciupirea de pe trackpad. Pe ecran tactil, atingerea alege o pată într-o rază de 26 px.
  - Pe ecranele înalte unghiul vertical crește (pînă la 58°), iar camera se depărtează în scene (`factorDistanta`), ca scena să nu devină o fîșie îngustă.
  - Pe telefoane: densitatea pixelilor e plafonată la 1,5, iar o scenă are cel mult 2500 de figuri (6000 pe desktop).
- **Prima pagină:**
  - Titlul e „Timișoara, 16–25 decembrie”; textele sînt mai mari.
  - Opțiunile sînt comutatoare, cu explicația în bulă la trecerea mouse-ului (sau sub opțiuni, la atingere).
  - **Modul comemorativ e strict 2D** (`momentComemorativ` în `regie.ts`): fără scene 3D; camera coboară de sus spre loc, panoul arată momentul, iar numele apar pe rînd.
- **Contact:** formular Web3Forms, trimis prin `fetch` fără să părăsim aplicația, cu cîmp-capcană `botcheck`. **Implementare:** autorul, codul sursă (github.com/geospatialorg/timisoara89), licența MIT (`LICENSE`), tehnologiile și datele.
- **Etichetele de după 1989** sînt scoase din hartă (`ANACRONIC` în `construieste_oras.py`): străzile „Martir …”, „Piața Consiliul Europei”, Family Plaza, Hornbach Pumptrack.
- **Prima victimă:** Rozalia-Irma Popescu (V188, momentul C120) e la 17 dec., 14:30, după Cronologia Memorialului (S320: str. Pestalozzi, lîngă Podul Decebal, „prima victimă a Revoluției”). Înainte era „seara”, deci 19:30. Decesul neatribuit din bilanțul lui Bălan (V213) intră în contor de la 16:45, nu de la 12:00.
- **Momente în același minut:** redarea și butoanele „Următorul/Anteriorul” trec prin toate momentele-cheie dintr-un minut (de exemplu C086, C087 și C090 la 19:00). Înainte se juca doar primul.
- **Contorul nu scade cît timp ceasul merge înainte:**
  - Un decedat deja numărat nu mai iese din contor.
  - Cînd mai multe scene cad în același minut, decedații lor sînt amînați înainte ca ceasul să ajungă la ei și intră în contor pe rînd, la momentul fiecăruia.
  - Înainte, la 19:00 pe 17 dec., contorul sărea la 35, apoi scădea la fiecare scenă.
  - Contorul scade doar cînd utilizatorul mută ceasul înapoi (bara de timp, „Anteriorul”).
  - La fiecare nume afișat contorul crește cu unu, și în modul comemorativ, și la momentele din același minut care nu sînt momente-cheie (de exemplu C088, la 19:00).
- **Clădirile care acoperă grupul din focus devin translucide** (`TRANSLUCID` în `cladiri.ts`):
  - Afectează doar porțiunea dintre cameră și punctul privit: un con de la cameră spre țintă, cu margini moi.
  - Efectul e o rarefiere în model Bayer, fără sortarea transparențelor, și se potrivește cu hașurile.
  - Funcționează doar în scenă și atinge clădirile, volumele iconice și treptele.
  - Exemplu: primul focus din Piața Traian (C105, 17 dec., 20:30), unde înainte un perete acoperea complet grupul.
- **În scene sînt doar cei uciși în stradă** (decizia autorului proiectului, 16.12.2026):
  - Cei morți mai tîrziu la spital (`decedat_ulterior_spital` = da, 12 persoane) sînt numărați în contor și apar în „Cei căzuți”, dar fără pată și fără scenă.
  - Excluși din aplicație (`EXCLUSI` în `build_app_data.py`): Ion Moldovanu (26 dec., împușcat accidental), Sorin Savu (22 dec., sinucidere) și Mircea Blându (caz controversat).
  - Bara de timp se oprește pe 25 decembrie; rezumatul din 26 dec. (C214) nu intră.
- **O moarte, o singură scenă:**
  - Un decedat numit sau descris de un moment al cronologiei apare în acel moment (`LEGATURI_MANUALE`, plus potrivirea după nume).
  - Ceilalți intră în momentul care descrie focul de la locul și ora lor, de orice importanță. Se preferă momentele care pomenesc morți și același loc; nu urmările („zace trupul”) și nici momentele doar cu răniți.
  - Momentele datate doar cu o parte a zilei („seara”) cădeau la 12:00; acum iau ora perioadei.
- **Scandările pe zile** (`LOZINCI_ZILE` în `app/src/audio/sunet.ts`, sursa S439):
  - Lozincile pomenite în textul momentului au prioritate. Urmează cele documentate ale zilei, cu condiții: „Fără violență!” și „Nu trageți…” doar cu forțe în scenă, „Criminalii!” doar după ce s-a tras, „Jos comunismul!” doar la Catedrală, pe 16/17 noaptea.
  - Panoul arată ce se scandează.
- **Avertismentul despre date** apare pe ecranul de intrare și în panoul „Contact”, cu adresa contact@geo-spatial.org și legăturile geo-spatial.org (groups.io, Slack, LinkedIn, Facebook, Mastodon, BlueSky).
- **Numele de azi** apar în paranteză în titlul panoului, doar cînd numele s-a schimbat (`numeAzi` în `interfata.ts`): „Piața Operei (azi Piața Victoriei)”.
- **Google Analytics** (gtag G-68DEKWGBTM) e în `index.html`, fără banner de consimțămînt (de discutat).
- **Fiecare decedat are momentul lui.**
  - 50 de decedați nu cădeau în niciun moment al cronologiei. Ei primesc 39 de momente derivate din registrul victimelor (`build_app_data.py`, id `M###`, tip `victime`).
  - Gruparea: ≤ 90 min și ≤ 350 m. Momentele apar cu numele, vîrsta și profesia, ca toate celelalte.
  - Bara de timp merge pînă la 26 decembrie, 18:00, pentru ultimii decedați din registru (24–26 dec.).
  - Patru corpuri neidentificate din morgă nu au dată; ele apar doar în „Cei căzuți”.
- **Treptele Catedralei** (`app/src/scene/trepte.ts`, `trepte` în istorie.json):
  - 10 trepte, 30 × 8 m, 1,6 m înălțime, pe fața de nord, din gazetar. Dimensiunile sînt de verificat.
  - Oamenii și petele de pe trepte stau la înălțimea treptei.
  - Treptele sînt rezervate mulțimii: forțele nu stau pe ele.
  - Cînd momentul e pe trepte, mulțimea stă pe ele și în fața lor, iar camera le privește din față.
  - Locul nou FATA_CATEDRALEI (un disc de 18 m în fața treptelor) înlocuiește zona largă pentru „fața Catedralei” (V113, V221, V224, V226).
- **Mulțimile:**
  - În jurul fiecărei victime dintr-un moment de mulțime stau 18 manifestanți.
  - Din 20 decembrie, adunările de ≥ 10.000 de oameni rămîn în scenă 36 de ore (Piața Operei a fost ocupată zi și noapte).
  - Declarațiile cu un număr mare în sursă (C178: „peste 100.000”) sînt mulțimi.
- **Vehiculele pomenite doar în textul momentului** (de exemplu „tancuri” la C120) se pun în scenă. Panoul spune că vin din text; numărul e presupus cînd sursa nu-l dă.
- **Sunetul:** fără focuri înainte de 17 decembrie. „Trage pantograful” nu mai e o împușcătură.
- **Interfața:**
  - Contorul de decedați e mai mare, cu un contur de hîrtie.
  - Un semn „Scena s-a încheiat” apare la sfîrșitul scenei, iar ▶| pulsează.
  - Meniul „Cronologie” listează toate momentele pe zile; un clic deschide scena momentului.
- **Saltul între momente dintr-o scenă deschisă** (|◀ ▶|) nu mai trece prin harta generală.
  - Camera zboară direct la scena nouă, cu o boltă pe măsura drumului: la mijloc se ridică cel mult de 3,5 ori distanța scenei.
  - Secvența scenei vechi se oprește pe loc (prin generație), inclusiv momentul unei victime aflat în curs.
- **Vehiculele în cadru:**
  - Un baraj cu vehicule se ancorează pe cea mai apropiată stradă destul de lată și lungă (≤ 70 m de punctul documentat), nu într-un colț între clădiri.
  - Momentele despre vehicule (deplasări de trupe, tancuri, blindate) se încadrează pe vehicule, de la 95–170 m, ca un tanc de 9 m să nu se piardă la 240 m printre sute de figuri.
- **Sunetul scenelor (`app/src/audio/sunet.ts`):** e sintetizat în browser cu Web Audio, fără înregistrări sau fișiere descărcate, și se poate opri.
  - **Straturi:**
    - murmurul mulțimii (vociferări din benzi de zgomot modulate ca silabele);
    - strigăte (voci din formanți);
    - scandări în ritmul lozincilor documentate: „Li-ber-ta-te”, „Jos Ceau-șes-cu”, „Ti-mi-șoa-ra”, „Azi în Timișoara, mîine-n toată țara”;
    - împușcături, cu ecoul străzii;
    - rafale de armă automată (~10/s) și mitralierele blindatelor, mai grave;
    - motoare diesel și zale de șenile;
    - geamuri sparte, flăcări, jeturi de apă;
    - urale și aplauze la proclamații.
  - **Scandările (`app/src/audio/cor.ts`)** sînt un cor de ~56 de voci strigate, randat o dată pe lozincă (OfflineAudioContext).
    - Fiecare voce are înălțimea, întîrzierea, tremurul și respirația ei; cîteva voci strigă liber peste scandare.
    - Calibrarea s-a făcut după înregistrarea de pe străzile Timișoarei din 17.12.1989, difuzată de Europa Liberă (YouTube 0REAzcbMwXc, 0–38 s), măsurată în browser.
    - Înregistrarea: bătaie la ~0,8 s, frază la ~3,2 s, vuiet continuu (dinamică ~10–15 dB), voci strigate în jur de 280 Hz, energie între 400 și 1600 Hz.
    - Corul randat: bătaie 0,82 s (autocorelație 0,18, în înregistrare 0,19), frază 3,18 s, spectru pe benzi la 1–4 dB de înregistrare (mai puțin sub 200 Hz).
    - Vocile din cor sînt încă mai puțin „sonore” decît în înregistrare: periodicitate mediană 0,45 față de 0,71.
  - **Alegerea (`profilScena`)** se face după tipul momentului, textul sursei și ce e în scenă (numărul de oameni, tancuri, TAB-uri, tunuri de apă).
    - Se trage doar dacă momentul e o deschidere a focului sau dacă sursa pomenește focuri.
    - Momentele de după („zace”, „cadavre”) sînt aproape liniștite.
  - **În scenă:** sunetul crește odată cu coborîrea camerei.
    - În momentul victimei focurile tac, iar restul se înăbușă (filtru trece-jos la 420 Hz).
    - Pauza suspendă sunetul.
    - Pe hartă nu se aude nimic.
  - **Comenzi:** butonul „Sunet pornit/oprit”, tasta M și opțiunea „sunet în scene” de la intrare. Alegerea se păstrează în localStorage.
  - Panoul scenei spune ce se aude, cu mențiunea „sintetizat, nu o înregistrare”.
- **Contorul de decedați** de sub ceas numără după ora împușcării. Victimele unei scene intră în contor abia în momentul lor.

Ce urmează (faza 3):
- oamenii hașurați: mulțimea care tremură, forțele brun-cazon;
- vehiculele;
- momentul victimei cu încetinire;
- aplatizarea terenului sub străzi;
- regia pe Theatre.js pentru cele 18 scene;
- verificarea `status_1989` pe KH-9.

## 10. Riscuri

| Risc | Atenuare |
|---|---|
| Lipsa hărților din 1989 | imagini satelitare declasificate (KH-9) + hărți sovietice + hărți turistice; cerere la Arhivele Naționale/Primărie/BJT (vezi raportul de hărți) |
| Surse contradictorii (ore, locuri, nume) | registrul păstrează variantele; aplicația arată varianta principală și mențiunea „surse divergente” |
| Drepturi foto/audio | contact timpuriu cu autorii (GISTM, Memorialul, fotografii) |
| Volumul de modelare | doar clădirile vizibile în scene; restul procedural |
| Performanță pe dispozitive slabe | mod 2D complet funcțional; 3D cu calitate adaptivă |
| Ton greșit (spectaculos) | revizuire cu oameni care au trăit evenimentele înainte de lansare |

---

*Detalii despre surse și date: `cercetare/00-registru-surse.md`, `cercetare/01…05-*.md`, `cercetare/date/`.*
