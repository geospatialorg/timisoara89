#!/usr/bin/env python3
"""Generează datele istorice pentru aplicație: app/public/data/istorie.json (+ iconice.json).

Intrări (cercetare/date/):
  cronologie_geo.csv | cronologie.csv          evenimente
  registru_victime_geo.csv | registru_victime.csv
  surse.csv
  cladiri_iconice.json                          (opțional) volumele clădirilor iconice

Reguli (PLAN §6, §8.2):
  * răniții nu primesc nume în aplicație (date personale ale unor oameni în viață);
  * fiecare rînd păstrează sursa și citatul;
  * ce nu are coordonate rămîne fără coordonate (apare doar în pomelnic / panouri).

Rulare: /opt/anaconda3/envs/geo-arm/bin/python -I scripts/build_app_data.py
"""
import csv
import json
import re
import unicodedata
import sys
from datetime import date, datetime, timezone
from pathlib import Path

RAD = Path(__file__).resolve().parent.parent
D = RAD / "cercetare" / "date"
OUT = RAD / "app" / "public" / "data"
ORIGINE = (206586.0, 479616.0)
T0 = date(1989, 12, 15)

PERIOADE = [  # ore aproximative pentru momentele date doar ca perioadă a zilei
    (r"noaptea\s+\d+\s*/\s*\d+|noaptea", 23 * 60 + 30),
    (r"după-amiaza\s*/\s*seara|dupa-amiaza\s*/\s*seara", 17 * 60 + 30),
    (r"seara", 19 * 60 + 30),
    (r"după-amiaz|dupa-amiaz", 15 * 60),
    (r"prânz|prînz|amiaz", 12 * 60 + 30),
    (r"dimineaț|dimineat", 9 * 60),
]


# Rînduri din registru care nu intră în aplicație (decizia autorului proiectului, 16.12.2026).
EXCLUSI = {
    "V321": "Ion Moldovanu (26 dec.): s-a împușcat accidental în dormitorul unității; nu e victimă a evenimentelor",
    "V212": "Mircea Blându: caz controversat (împușcat în Gara de Est, mort la spital pe 26 dec.; exclus și de Bălan)",
    "V242": "Sorin Savu (22 dec., aeroport): sinucidere (RML 1056/A); nu e victimă a evenimentelor",
}

# Decedați descriși de un moment al cronologiei fără să fie numiți (inițiale, „militari uciși”): id victimă → id moment.
LEGATURI_MANUALE = {
    "V320": "C213",  # civilul „E.P.” de la ICRAL = Petru-Matei Ebner (Rechizitoriu 2022, p. 243; Bălan)
    "V253": "C206",  # santinelele CENTROFARM ucise cînd garda „se crede atacată” (Bălan 2011, p. 142)
    "V296": "C206",
    # cei trei uciși pe treptele Catedralei în 18 dec. sînt în momentul care descrie focul asupra lor, nu împărțiți în două scene
    "V220": "C130", "V221": "C130", "V222": "C130",
    "V093": "C100",  # Angela-Elena Sava: „în aceleași împrejurări ca surorile Caceu” (coloana de pe Podul Mihai Viteazu)
}

# Perioadele din precizie_ora („parte_a_zilei:seara”), cînd momentul nu are oră.
PERIOADA_ZILEI = {"dimineața": "dimineața", "ziua": "prânz", "seara": "seara", "noaptea": "noaptea", "după-amiaza": "după-amiaza"}


# V213: decesul neatribuit din bilanțul lui Bălan pentru 17 dec. (64 de împușcați). Fără oră, ar cădea la 12:00 și ar
# apărea în contor înaintea Rozaliei-Irma Popescu (14:30, prima victimă); împușcăturile mortale încep la 16:45.
ORA_CONTOR = {"V213": (2 * 1440 + 16 * 60 + 45, "ora necunoscută (împușcat în 17 dec.)")}


def interval_ora(r, t):
    """Intervalul (minute) în care sursa pune împușcarea: „~23:00” → ±20 min, „după 19:00” → 19:00–23:00,
    „(16:00-18:00)” → 16:00–18:00, „seara” → 17:00–23:59, „noaptea 17/18” → 21:00–04:00, „ora 1,50” → 01:50."""
    ora, zi = (r["ora"] or "").lower(), (t // 1440) * 1440
    if m := re.search(r"ora (\d{1,2})[,.:](\d{2})", ora):  # ora din jurnal, după miezul nopții
        h = int(m.group(1)) * 60 + int(m.group(2)); h += 1440 if h < 12 * 60 and "noaptea" in ora else 0
        return zi + h, zi + h
    ore = [int(h) * 60 + int(mn) for h, mn in re.findall(r"(\d{1,2})[:.](\d{2})", ora)]
    if len(ore) >= 2:
        return zi + ore[0], zi + ore[1]
    if ore:
        if "după" in ora:
            return zi + ore[0], zi + ore[0] + 240
        return zi + ore[0] - (20 if re.search(r"~|cca|circa", ora) else 0), zi + ore[0] + (20 if re.search(r"~|cca|circa", ora) else 0)
    for pat, (a, b) in [(r"noaptea", (21 * 60, 28 * 60)), (r"după-amiaza\s*/\s*seara", (14 * 60, 24 * 60)),
                        (r"seara", (17 * 60, 24 * 60)), (r"după-amiaz", (12 * 60, 19 * 60)),
                        (r"prânz|prînz", (11 * 60 + 30, 14 * 60)), (r"dimineaț", (6 * 60, 12 * 60))]:
        if re.search(pat, ora):
            return zi + a, zi + b
    return t - 120, t + 120


def anonimizeaza_raniti(rez: dict, vi_rows: list) -> None:
    """GDPR (PLAN §8.2): răniții nu apar cu nume în aplicație. Numele lor, oriunde apar în texte (citate din cronologie,
    dispozitive, incertitudini), sînt înlocuite cu inițialele: „Ion Popescu (30 ani)” → „I. P. (30 ani)”.
    Numele celor decedați rămîn (memorialul îi numește)."""
    def initiale(*parti):
        return " ".join(f"{w[0]}." for p in parti for w in re.split(r"[\s-]+", p.strip()) if w)
    def forme(r):
        pren, num = r["prenume"].strip(), r["nume"].strip()
        if not pren or not num or len(num) < 3:
            return []
        p1 = pren.split()[0].split("-")[0]
        prenume_re = r"(?:" + "|".join(re.escape(x) for x in re.split(r"[\s-]+", pren) if len(x) > 1) + r")"
        # prenume [alt prenume] nume / nume prenume [alt prenume]; nu în interiorul unui nume compus (Dan-Andrei Jubea)
        return [re.compile(rf"(?<![\w-]){prenume_re}(?:[\s-]+{prenume_re})*\s+{re.escape(num)}\b"),
                re.compile(rf"(?<![\w-]){re.escape(num)}(?:-\w+)?\s+{prenume_re}(?:[\s-]+{prenume_re})*\b")], initiale(pren.split()[0], num)
    raniti = [r for r in vi_rows if r["statut"] and not r["statut"].startswith("decedat") and r["statut"] != "martor"]
    tipare = []
    for r in raniti:
        f = forme(r)
        if f:
            tipare.append(f)
    # răniți sau reținuți numiți doar în cronologie (nu și în registru)
    for nume_complet, ini in (("Ioan Viorel Andrei", "I. V. A."), ("Ion Bănicioiu", "I. B."), ("Bănicioiu", "B."), ("Silvia Clipa", "S. C.")):
        tipare.append(([re.compile(rf"(?<![\w-]){re.escape(nume_complet)}\b")], ini))
    n = 0
    def curata(text):
        nonlocal n
        if not isinstance(text, str) or not text:
            return text
        for res, ini in tipare:
            for rx in res:
                text, k = rx.subn(ini, text)
                n += k
        return text
    for coll, campuri in (("evenimente", ("descriere", "citat", "actori", "victimeText", "nr")),
                          ("dispozitive", ("citat", "nume", "actori", "nota")),
                          ("victime", ("citat", "incertitudini", "loc"))):
        for o in rez.get(coll, []):
            for c in campuri:
                if c in o:
                    o[c] = curata(o[c])
    for v in rez["victime"]:  # răniții: nici incertitudinile (variante de grafie a numelui), nici citatul
        if not v["statut"].startswith("decedat"):
            v["incertitudini"] = ""
            v["citat"] = ""
            v["nume"] = None
    print(f"nume de răniți înlocuite cu inițialele: {n}")


def citeste(nume_geo: str, nume: str):
    p = D / nume_geo
    if not p.exists():
        p = D / nume
        print(f"atenție: {nume_geo} lipsește, folosesc {nume} (fără coordonate)", file=sys.stderr)
    with open(p, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def minute(data: str, ora: str):
    """(minute de la 15 dec. 00:00, text de afișat, exactă?)"""
    data = (data or "").strip()
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", data)
    if not m:
        return None, ora or "", False
    zi = (date(int(m.group(1)), int(m.group(2)), int(m.group(3))) - T0).days
    ora = (ora or "").strip()
    h = re.search(r"(\d{1,2})[:.](\d{2})", ora)
    if h:
        return zi * 1440 + int(h.group(1)) * 60 + int(h.group(2)), ora, True
    for pat, mn in PERIOADE:
        if re.search(pat, ora, re.I):
            return zi * 1440 + mn, ora, False
    return zi * 1440 + 12 * 60, ora, False


def xz(r):
    try:
        E, N = float(r.get("E_3844") or ""), float(r.get("N_3844") or "")
    except ValueError:
        return None, None
    return round(E - ORIGINE[0], 1), round(-(N - ORIGINE[1]), 1)


def num(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def iconice(spec: list) -> list:
    """Specificația din cercetare (lat/lon, OSM) → coordonate locale pentru app/src/scene/iconice.ts."""
    import geopandas as gpd
    from osgeo import gdal
    from pyproj import Transformer
    from shapely.geometry import MultiPolygon, Polygon
    gdal.UseExceptions()
    tr = Transformer.from_crs("EPSG:4326", "EPSG:3844", always_xy=True)
    cl = gpd.read_file(RAD / "date" / "oras1989.gpkg", layer="cladiri_1989", columns=["osm_tip", "osm_id"])
    ds = gdal.Open(str(RAD / "date" / "dem" / "copdem30_timisoara_3844_25m_teren.tif"))
    dem, gt = ds.GetRasterBand(1).ReadAsArray(), ds.GetGeoTransform()

    def alt(E, N):
        c, r = int((E - gt[0]) / gt[1]), int((N - gt[3]) / gt[5])
        return float(dem[r, c]) - 89.16

    def loc(lon, lat):
        E, N = tr.transform(lon, lat)
        return E - ORIGINE[0], -(N - ORIGINE[1]), E, N

    def inele(poly):
        out = []
        polys = list(poly.geoms) if isinstance(poly, MultiPolygon) else [poly]
        for p in polys:
            ext = [v for x, y in list(p.exterior.coords)[:-1] for v in (round(x - ORIGINE[0], 2), round(-(y - ORIGINE[1]), 2))]
            gol = [[v for x, y in list(i.coords)[:-1] for v in (round(x - ORIGINE[0], 2), round(-(y - ORIGINE[1]), 2))] for i in p.interiors]
            out.append((ext, gol))
        return out

    def f(d, *chei, implicit=0.0):
        for k in chei:
            v = d.get(k)
            if isinstance(v, (int, float)):
                return float(v)
        return implicit

    rez = []
    for b in spec:
        if b.get("exista_1989") is False:
            continue
        osm = b.get("osm") or {}
        ascunde = []
        if osm.get("id"):
            ascunde.append(f"{osm.get('tip', 'way')}/{osm['id']}")
        for p in osm.get("parti") or []:
            if p.get("id"):
                ascunde.append(f"{p.get('tip', 'way')}/{p['id']}")
        if not b.get("lat") or not b.get("lon"):
            continue
        _, _, E0, N0 = loc(b["lon"], b["lat"])
        out = {"id": b["id"], "nume": b.get("nume_1989", b["id"]), "baza": round(alt(E0, N0), 2), "ascunde": ascunde,
               "corpuri": [], "turnuri": [], "cupole": [], "estimat": bool(b.get("estimat"))}
        for v in b.get("volume") or []:
            tip = v.get("tip")
            if tip == "pod" and isinstance(v.get("amprenta"), list):
                cota = f(v, "cota_tablier_m")
                geom = Polygon([tr.transform(lon, lat) for lon, lat in v["amprenta"]]).buffer(0)
                for ext, gol in inele(geom):
                    out["corpuri"].append({"inel": ext, "goluri": gol, "hJos": cota - f(v, "grosime_tablier_m", implicit=1.2),
                                           "hCornisa": cota + f(v, "parapet_m", implicit=1.0), "hCoama": cota + f(v, "parapet_m", implicit=1.0),
                                           "acoperis": "plat"})
                if isinstance(v.get("osm"), str):
                    ascunde.append(v["osm"])
                continue
            if tip not in ("turn", "cupola") and v.get("amprenta") is not None:
                tip = "corp"
            if tip == "corp":
                am = v.get("amprenta", "osm")
                geom = None
                if am == "osm" or (isinstance(am, dict) and am.get("osm")):
                    ref = am if isinstance(am, dict) else osm
                    t = ref.get("tip", "way"); i = ref.get("id")
                    sel = cl[(cl["osm_tip"] == t) & (cl["osm_id"] == i)] if i else cl.iloc[0:0]
                    if len(sel):
                        geom = sel.geometry.union_all() if hasattr(sel.geometry, "union_all") else sel.geometry.unary_union
                elif isinstance(am, list) and len(am) >= 3:
                    geom = Polygon([tr.transform(lon, lat) for lon, lat in am])
                if geom is None or geom.is_empty:
                    print(f"  {b['id']}: corp fără amprentă ({am})", file=sys.stderr)
                    continue
                hc = f(v, "inaltime_cornisa_m", implicit=f(b, "inaltime_cornisa_m", implicit=12))
                hk = f(v, "inaltime_coama_m", implicit=f(b, "inaltime_coama_m", implicit=hc))
                for ext, gol in inele(geom):
                    out["corpuri"].append({"inel": ext, "goluri": gol, "hCornisa": hc, "hCoama": max(hk, hc),
                                           "acoperis": v.get("acoperis") or b.get("acoperis") or "plat"})
            elif tip in ("turn", "cupola") and v.get("lat") and v.get("lon"):
                x, z, _, _ = loc(v["lon"], v["lat"])
                if tip == "turn":
                    bm = v.get("baza_m") or [6, 6]
                    out["turnuri"].append({"x": round(x, 2), "z": round(z, 2), "latime": float(bm[0]), "adancime": float(bm[1] if len(bm) > 1 else bm[0]),
                                           "rotatie": f(v, "rotatie_grade"), "hBaza": f(v, "baza_m_peste_sol"),
                                           # inaltime_corp_m e absolută în JSON (06-cladiri-iconice.md); geometria vrea înălțimea deasupra bazei
                                           "hCorp": f(v, "inaltime_corp_m", implicit=20) - (f(v, "baza_m_peste_sol") or 0),
                                           "coif": v.get("coif") or "piramida",
                                           "hCoif": f(v, "inaltime_coif_m")})
                else:
                    out["cupole"].append({"x": round(x, 2), "z": round(z, 2), "diametru": f(v, "diametru_m", implicit=10),
                                          "hBaza": f(v, "baza_m_peste_sol"), "hTambur": f(v, "inaltime_tambur_m"),
                                          "hCupola": f(v, "inaltime_cupola_m", implicit=f(v, "diametru_m", implicit=10) / 2)})
        if out["corpuri"] or out["turnuri"] or out["cupole"]:
            rez.append(out)
    return rez


def plaseaza_aproximativ(victime: list, vi_rows: list) -> int:
    """PLAN §6: victimele cu loc „strada”/„zona” primesc un punct determinist (seed = id),
    în zona documentată (poligonul din gazetar sau cercul de incertitudine), doar pe spațiu
    public din 1989 (străzi + piețe), la cel puțin 4 m de alte victime."""
    import hashlib
    import geopandas as gpd
    import numpy as np
    import shapely
    gz = D / "gazetar_zone.gpkg"
    st = gpd.read_file(RAD / "date" / "oras1989.gpkg", layer="strazi_1989")
    st = st[st["status_1989"].isin(["probabil", "necunoscut"])]
    public = shapely.union_all(st.geometry.buffer(st["latime_m"].fillna(8).values / 2).values)
    zone = {}
    if gz.exists():
        z = gpd.read_file(gz, layer="zone")
        zone = {r["loc_id"]: r.geometry for _, r in z.iterrows() if r.geometry is not None}
    puse = []
    n = 0
    rand = {r["id"]: r for r in vi_rows}  # pe id, nu pe poziție: unele rînduri (martorii) nu devin victime
    for v in victime:
        r = rand[v["id"]]
        if v["x"] is None or v["precizie"] not in ("strada", "zona"):
            continue
        E, N = v["x"] + ORIGINE[0], -v["z"] + ORIGINE[1]
        zona = zone.get(r.get("loc_id"))
        if zona is None:
            zona = shapely.Point(E, N).buffer(min(v["raza"] or 80, 300))
        tinta = zona.intersection(public)
        if tinta.is_empty:
            tinta = zona
        rng = np.random.default_rng(int(hashlib.sha1(v["id"].encode()).hexdigest()[:12], 16))
        xmin, ymin, xmax, ymax = tinta.bounds
        ales = None
        for _ in range(400):
            x, y = rng.uniform(xmin, xmax), rng.uniform(ymin, ymax)
            if shapely.contains_xy(tinta, x, y) and all((x - a) ** 2 + (y - b) ** 2 > 16 for a, b in puse):
                ales = (x, y); break
        if ales is None:
            p = tinta.representative_point(); ales = (p.x, p.y)
        puse.append(ales)
        v["x"], v["z"] = round(ales[0] - ORIGINE[0], 1), round(-(ales[1] - ORIGINE[1]), 1)
        v["plasat"] = True
        n += 1
    return n


# --- dispozitive și mulțimi (PLAN §5.3): numere extrase din textul liber, cu estimări marcate ---
IMPLICIT_EFECTIV = {"cordon": 60, "baraj": 40, "pază obiectiv": 30, "patrulă": 10, "coloană": 40, "tun de apă": 6, "câini": 8}
DURATA_IMPLICITA = {"cordon": 240, "baraj": 240, "pază obiectiv": 720, "patrulă": 180, "coloană": 60, "tun de apă": 90, "câini": 180}
SUBUNITATI = [(r"plutoan|pluton", 30), (r"companii|companie", 100), (r"grup[eă]", 8), (r"patrul[eă]", 6), (r"echipaj", 4), (r"subunit", 30)]


def efectiv(text: str):
    """(număr de oameni, estimat?) din texte ca „80 cadre”, „9 × 10”, „2 plutoane”, „30-40”, „~160”."""
    t = re.sub(r"\([^)]*\)", "", (text or "").lower()).replace("~", "")
    if re.search(r"tren|tanc|\btab", t):  # vehicule, nu oameni
        return None, True
    if not t.strip():
        return None, True
    m = re.search(r"(\d+)\s*(?:militari|cadre|oameni|soldați|milițieni)", t)
    if m and re.search(r"patrul|plutoan|grup", t):
        return int(m.group(1)), False
    tot, estimat = 0, False
    for parte in re.split(r"\+|,|;| și ", t):
        parte = parte.strip()
        if m := re.search(r"(\d+)\s*[×x]\s*(\d+)", parte):
            tot += int(m.group(1)) * int(m.group(2)); continue
        if m := re.search(r"(\d+)\s*-\s*(\d+)", parte):
            tot += (int(m.group(1)) + int(m.group(2))) // 2; continue
        n = re.search(r"(\d+)", parte)
        k = int(n.group(1)) if n else (1 if re.search(r"\bun\b|\bo\b|^\D*(pluton|grup|patrul)", parte) else 0)
        mult = next((v for pat, v in SUBUNITATI if re.search(pat, parte)), None)
        if mult:
            tot += k * mult; estimat = True
        else:
            tot += k
    return (tot or None), estimat


VEHICULE = [("tanc", r"tanc"), ("tab", r"\btab\b|transportor|blindat|tehnică militară"), ("camion", r"camio"),
            ("pompieri", r"pompier"), ("troleibuz", r"troleibuz"), ("aro", r"\baro\b"), ("auto", r"dacia|lada|autoturism|mașin[iă](?! de pompieri)|autovehicul")]


def vehicule(text: str, tip: str):
    """Listă [{tip, n, estimat}] din „2 TAB”, „5 tancuri”, „transportoare blindate, camioane”; aeronavele nu se desenează."""
    out = []
    for bucata in re.split(r"[;,+]| și ", (text or "").lower()):
        if re.search(r"elicopter|avion", bucata):
            continue
        for cheie, pat in VEHICULE:
            if re.search(pat, bucata):
                n = re.search(r"(\d+)", bucata)
                singular = re.search(r"\b(tab|autoturism|mașină|autocamion|camion|tanc|transportor|autovehicul)\b(?!-)", bucata)
                out.append({"tip": cheie, "n": min(int(n.group(1)) if n else (1 if singular else 2), 12), "estimat": not n})
                break
    if tip == "tun de apă" and not any(v["tip"] == "pompieri" for v in out):
        out.append({"tip": "pompieri", "n": 1, "estimat": True})
    return out


TIPURI_MULTIME = {"adunare", "marș", "confruntare", "deschiderea_focului", "incendiere", "negociere", "arestări"}
NU_MULTIME = r"militar|patrul|tanc|unități|coloan|tren|milițien|cadre|pluton|TAB|dispozitiv|ofițer|soldați"


def multime(r):
    """Cîți demonstranți descrie evenimentul (None dacă nu e o mulțime) și dacă numărul e estimat de noi."""
    t = (r["nr_estimativ_persoane"] or "").lower()
    if r["tip_eveniment"] not in TIPURI_MULTIME:
        # declarații, proclamații etc.: mulțime doar dacă sursa dă un număr mare de oameni (ex. „peste 100.000”)
        m = re.search(r"(\d[\d.]*)", t)
        if m and not re.search(NU_MULTIME, t, re.I) and int(m.group(1).replace(".", "")) >= 1000:
            return int(m.group(1).replace(".", "")), False
        return None, False
    if re.search(NU_MULTIME, t, re.I):
        t = ""
    if m := re.search(r"(\d[\d.]*)\s*-\s*(\d[\d.]*)", t):
        return (int(m.group(1).replace(".", "")) + int(m.group(2).replace(".", ""))) // 2, False
    if m := re.search(r"(\d[\d.]*)", t):
        return int(m.group(1).replace(".", "")), False
    for pat, v in [(r"zeci de mii", 20000), (r"mii", 2000), (r"sute", 300), (r"zeci", 40)]:
        if re.search(pat, t):
            return v, True
    return 300, True  # număr neprecizat în sursă


def dispozitive():
    rows = citeste("dispozitive_forte_geo.csv", "dispozitive_forte.csv")
    # intervale pentru dispozitivele fără oră (sursă / reper din cronologie / presupus) — cercetare/date/dispozitive_ore.csv
    ore = {}
    if (D / "dispozitive_ore.csv").exists():
        with open(D / "dispozitive_ore.csv", encoding="utf-8") as f:
            ore = {r["id"]: r for r in csv.DictReader(f)}
    out = []
    for r in rows:
        x, z = xz(r)
        if x is None:
            continue
        t, _, exacta = minute(r["data"], r["ora_start"])
        if t is None:
            continue
        tip = r["tip_dispozitiv"]
        if not exacta:  # oră necunoscută: tot ziua (marcat)
            t = t - t % 1440
        tsf, _, _ = minute(r["data"], r["ora_sfarsit"]) if r["ora_sfarsit"] else (None, "", False)
        if tsf is None or tsf <= t:
            tsf = t + (1440 if not exacta else DURATA_IMPLICITA.get(tip, 180))
        precizie_ora, metoda_ora = ("exactă" if exacta else "zi"), ""
        if r["id"] in ore:
            o = ore[r["id"]]
            t, _, _ = minute(o["data_start"], o["ora_start"])
            tsf = 11 * 1440 if o["data_sfarsit"] == "deschis" else minute(o["data_sfarsit"], o["ora_sfarsit"])[0]
            precizie_ora, metoda_ora = o["precizie_ora"], o["metoda"]
        n, est = efectiv(r["efectiv"])
        if n is None:
            n, est = IMPLICIT_EFECTIV.get(tip, 20), True
        civil = "civil" in (r["echipament_vizual"] or "").lower()
        out.append({
            "id": r["id"], "t": t, "tSf": tsf, "oraCunoscuta": exacta, "precizieOra": precizie_ora, "metodaOra": metoda_ora,
            "loc": r["loc_toponim_1989"],
            "x": x, "z": z, "raza": num(r.get("raza_m")), "precizie": r.get("precizie_loc"),
            "unitate": r["unitate"], "structura": r["structura"], "tip": tip,
            "efectiv": n, "efectivEstimat": est, "efectivText": r["efectiv"],
            "vehicule": vehicule(r["vehicule"], tip), "vehiculeText": r["vehicule"],
            "civil": civil, "echipament": r["echipament_vizual"], "foc": r["a_deschis_focul"],
            "sursa": r["sursa"], "citat": r["citat_scurt"],
        })
    return out


def trepte():
    """Treptele Catedralei (PLAN §9.2): un șir de trepte pe fața de nord, din punctele gazetarului
    (TREPTE_CATEDRALA = la 6 m de zid, FATA_CATEDRALEI = 14 m mai departe, pe aceeași direcție).
    Dimensiuni aproximative (lățime 30 m, adîncime 8 m, 10 trepte, 1,6 m): de verificat pe planul din 1989."""
    with open(D / "gazetar_locuri.csv", encoding="utf-8") as f:
        L = {r["loc_id"]: r for r in csv.DictReader(f)}
    if "TREPTE_CATEDRALA" not in L or "FATA_CATEDRALEI" not in L:
        return []
    import math
    tx, tz = float(L["TREPTE_CATEDRALA"]["E_3844"]) - ORIGINE[0], -(float(L["TREPTE_CATEDRALA"]["N_3844"]) - ORIGINE[1])
    fx, fz = float(L["FATA_CATEDRALEI"]["E_3844"]) - ORIGINE[0], -(float(L["FATA_CATEDRALEI"]["N_3844"]) - ORIGINE[1])
    d = math.hypot(fx - tx, fz - tz)
    ux, uz = (fx - tx) / d, (fz - tz) / d
    return [{"nume": "treptele Catedralei Mitropolitane", "x": round(tx - ux * 6, 1), "z": round(tz - uz * 6, 1),
             "ux": round(ux, 4), "uz": round(uz, 4), "latime": 30.0, "adancime": 8.0, "trepte": 10, "inaltime": 1.6,
             "nota": "poziție din gazetar (fața de nord a Catedralei); dimensiuni aproximative, de verificat"}]


def main():
    ev_rows = citeste("cronologie_geo.csv", "cronologie.csv")
    vi_rows = citeste("registru_victime_geo.csv", "registru_victime.csv")

    victime = []
    for r in vi_rows:
        if r["statut"] == "martor":  # rînduri păstrate pentru trasabilitate (ex. V153), nu victime
            continue
        if r["id"] in EXCLUSI:
            print(f"exclus: {r['id']} — {EXCLUSI[r['id']]}")
            continue
        t, ora_txt, _ = minute(r["data"], r["ora"])
        if r["id"] in ORA_CONTOR:  # rînduri de bilanț fără oră: intră în contor de la ora la care puteau avea loc
            t, ora_txt = ORA_CONTOR[r["id"]]
        x, z = xz(r)
        decedat = r["statut"].startswith("decedat")
        nr = int(num(r.get("numar_persoane")) or 1)
        nume = None
        if decedat and r["nume"] and nr <= 1:
            nume = " ".join(s for s in [r["prenume"].strip(), r["nume"].strip()] if s)
        varsta = num(r["varsta"])
        victime.append({
            "id": r["id"], "statut": r["statut"], "nume": nume,
            "varsta": int(varsta) if varsta else None, "profesia": r["profesia"] or None, "sex": r["sex"] or None,
            "t": t, "oraText": ora_txt, "data": r["data"],
            "loc": r["loc_toponim_1989"] or r["loc_precis"], "zona": r["zona_balan"],
            "x": x, "z": z, "precizie": r.get("precizie_loc") or ("necunoscut" if x is None else "zona"),
            "raza": num(r.get("raza_m")),
            "incinerat": (r["incinerat"] or "").lower().startswith("da"), "nrPersoane": nr,
            "sursa": r["sursa_principala"], "citat": r["citat_scurt"] if decedat else "",
            "incertitudini": r["incertitudini"],
            # a murit mai tîrziu, la spital: numărat în contor și în „Cei căzuți”, dar nu pus în scenă (în scene: doar cei uciși în stradă)
            "spital": decedat and (r.get("decedat_ulterior_spital") or "").strip().lower().startswith("da"),
        })

    if any(r.get("E_3844") for r in vi_rows):
        print(f"victime plasate aproximativ pe spațiu public: {plaseaza_aproximativ(victime, vi_rows)}")

    evenimente = []
    for r in ev_rows:
        ora = r["ora_start"]
        if not ora.strip() and r["precizie_ora"].startswith("parte_a_zilei:"):  # altfel ar cădea la 12:00
            ora = PERIOADA_ZILEI.get(r["precizie_ora"].split(":", 1)[1], "")
        t, _, _ = minute(r["data"], ora)
        tsf, _, _ = minute(r["data"], r["ora_sfarsit"]) if r["ora_sfarsit"] else (None, "", False)
        x, z = xz(r)
        evenimente.append({
            "id": r["id"], "t": t, "tSf": tsf, "precizieOra": r["precizie_ora"],
            "loc": r["loc_toponim_1989"], "locAzi": r["loc_actual"], "zona": r["zona"],
            "tip": r["tip_eveniment"], "descriere": r["descriere"], "actori": r["actori"],
            "nr": r["nr_estimativ_persoane"], "importanta": int(num(r["importanta"]) or 3),
            "sursa": r["sursa"], "citat": r["citat_scurt"],
            "x": x, "z": z, "precizie": r.get("precizie_loc") or ("necunoscut" if x is None else ""),
            "raza": num(r.get("raza_m")),
            "victime": [], "victimeText": r["victime_legate"],
        })
        evenimente[-1]["multime"], evenimente[-1]["multimeEstimata"] = multime(r)
    # bara de timp se oprește la 25 dec.: momentele de după (rezumatul din 26 dec. al rechizitoriului) nu intră
    for e in evenimente:
        if e["t"] is not None and e["t"] >= 11 * 1440:
            print(f"în afara barei de timp (după 25 dec.): {e['id']} — {e['descriere'][:70]}")
    evenimente = [e for e in evenimente if e["t"] is not None and e["t"] < 11 * 1440]
    evenimente.sort(key=lambda e: e["t"])

    # Legătura victime ↔ momente-cheie, derivată automat (cronologia are doar text liber):
    # decedați la ≤ max(400 m, raza evenimentului) de loc, între t−30 min și sfîrșitul evenimentului (sau t+150 min).
    # Fiecare decedat e legat de cel mai apropiat (în timp) moment-cheie care îl acoperă.
    import math
    in_scena = lambda v: v["statut"].startswith("decedat") and not v["spital"] and v["x"] is not None and v["t"] is not None
    reg = {r["id"]: r for r in vi_rows}
    dupa_id = {e["id"]: e for e in evenimente}

    # 1. Decedații numiți (sau identificați) de un moment al cronologiei apar în acel moment, nu într-o altă scenă:
    # altfel aceeași moarte ar fi povestită de două ori, la ore diferite (ex. Rozalia Irma Popescu, C120).
    def fara_diacritice(x):
        return unicodedata.normalize("NFD", x or "").encode("ascii", "ignore").decode().lower()
    exact = lambda o: bool(re.search(r"\d{1,2}[:.]\d{2}", o or ""))
    legaturi_text = []
    for v in victime:
        if not in_scena(v):
            continue
        r = reg[v["id"]]
        e = dupa_id.get(LEGATURI_MANUALE.get(v["id"], ""))
        if e is None and r["nume"].strip():
            sur = re.escape(fara_diacritice(r["nume"]).strip())
            pren = [re.escape(p) for p in re.split(r"[- ]", fara_diacritice(r["prenume"])) if len(p) > 2]
            if pren:
                g = "(" + "|".join(pren) + ")"
                re_nume = re.compile(rf"\b{g}(\s+{g})?\s+{sur}\b|\b{sur}\s+{g}\b")  # prenume [prenume] nume sau nume prenume
                cand = [e for e in evenimente if e["x"] is not None and e["t"] // 1440 == v["t"] // 1440
                        and re_nume.search(fara_diacritice(" ".join([e["descriere"], e["citat"], e["victimeText"]])))]
                e = min(cand, key=lambda e: abs(e["t"] - v["t"])) if cand else None
        if e is None:
            continue
        ev_exact = e["precizieOra"] in ("exact", "interval")
        vechi = v["t"]
        if not ev_exact and exact(r["ora"]):
            e["t"] = min(e["t"], v["t"] - 1) if e["victime"] else v["t"] - 1  # momentul vag ia ora din registru
        else:
            v["t"] = e["t"]  # ora victimei vine din momentul care o descrie
        e["victime"].append(v["id"])
        legaturi_text.append(v["id"])
        print(f"legat din text: {v['id']} {v['nume']} → {e['id']} (registru {vechi}, moment {e['t']})")
    evenimente.sort(key=lambda e: e["t"])

    legati_text_set = set(legaturi_text)

    # 2. Ceilalți, după loc și oră: în momentul cronologiei care descrie focul de acolo, la ora aceea (orice importanță),
    # ca aceeași moarte să nu fie povestită o dată de cronologie și încă o dată de un moment derivat.
    FOC = re.compile(r"trag|focul|\bfoc\b|împușc|ucis|morți|mort\b|rafal", re.I)
    MORTI = re.compile(r"ucis|morți|mort\b|decedat", re.I)
    DUPA = re.compile(r"\bzace|cadavr|trupul", re.I)  # urmarea, nu împușcarea
    GENERIC = {"piata", "strada", "calea", "zona", "langa", "bulevardul", "intersectia", "mitropolitane", "spatele", "complexul"}
    cuvinte_loc = lambda x: {w[:7] for w in re.split(r"[^a-z]+", fara_diacritice(x)) if len(w) >= 5 and w not in GENERIC}
    cheie = [e for e in evenimente if e["x"] is not None and e["tip"] != "victime"
             and not DUPA.search(e["descriere"])
             and not (re.search(r"răni", e["victimeText"]) and not MORTI.search(e["victimeText"]))  # doar răniți
             and (e["importanta"] == 1 or FOC.search(e["descriere"] + " " + e["victimeText"]))]
    for v in victime:
        if not in_scena(v) or v["id"] in legaturi_text:
            continue
        lo, hi = interval_ora(reg[v["id"]], v["t"])
        exacta = hi - lo <= 30
        cand = []
        for e in cheie:
            sf = e["tSf"] if e["tSf"] and e["tSf"] > e["t"] else e["t"]
            # ora momentului trebuie să cadă în intervalul dat de registru (± 60 min dacă ora e exactă, ± 30 altfel)
            if sf < lo - (60 if exacta else 30) or e["t"] > hi + (60 if exacta else 30):
                continue
            d = math.hypot(v["x"] - e["x"], v["z"] - e["z"])
            if d > max(400, e["raza"] or 0):
                continue
            morti = bool(MORTI.search(e["descriere"] + " " + e["victimeText"]))
            acelasi_loc = bool(cuvinte_loc(v["loc"] or "") & cuvinte_loc(e["loc"] + " " + e["descriere"]))
            cost = (abs(e["t"] - v["t"]) / 60 + d / 200 - (1.5 if morti else 0) - (0.5 if e["importanta"] == 1 else 0)
                    - (2 if acelasi_loc else 0))
            cand.append((cost, e))
        if cand:
            e = min(cand, key=lambda c: c[0])[1]
            e["victime"].append(v["id"])
            if not exacta or abs(e["t"] - v["t"]) <= 60:
                v["t"] = max(e["t"], min(v["t"], sf if (sf := (e["tSf"] or e["t"])) > e["t"] else e["t"]))
    for e in evenimente:
        if e["victime"]:
            e["legaturaVictime"] = ("luată din textul momentului, care îi descrie" if all(i in legati_text_set for i in e["victime"])
                                    else "derivată automat (loc, oră și ce descrie momentul)")
        else:
            e["legaturaVictime"] = ""

    # Fiecare decedat are momentul lui (PLAN §7.2): cei care nu cad într-un moment al cronologiei primesc
    # un moment derivat din registrul victimelor, grupați cînd sînt aproape în timp (≤ 90 min) și loc (≤ 350 m).
    legati = {i for e in evenimente for i in e["victime"]}
    rest = sorted((v for v in victime if in_scena(v) and v["id"] not in legati), key=lambda v: v["t"])
    grupuri = []
    for v in rest:
        g = next((g for g in grupuri if v["t"] - g[0]["t"] <= 90
                  and math.hypot(v["x"] - g[0]["x"], v["z"] - g[0]["z"]) <= 350), None)
        if g: g.append(v)
        else: grupuri.append([v])
    for k, g in enumerate(grupuri, 1):
        numiti = [v["nume"] for v in g if v["nume"]]
        anonimi = len(g) - len(numiti)
        cine = ", ".join(numiti + ([f"{anonimi} persoane neidentificate" if anonimi > 1 else "o persoană neidentificată"] if anonimi else []))
        v0 = g[0]
        evenimente.append({
            "id": f"M{k:03d}", "t": v0["t"] - 1, "tSf": g[-1]["t"] + 10, "precizieOra": "din registrul victimelor",
            "loc": v0["loc"], "locAzi": "", "zona": v0["zona"], "tip": "victime",
            "descriere": f"{'Este ucis' if len(g) == 1 and v0['sex'] != 'F' else 'Este ucisă' if len(g) == 1 else 'Sînt uciși'}: {cine}.",
            "actori": "", "nr": "", "importanta": 1, "sursa": v0["sursa"], "citat": v0["citat"],
            "x": v0["x"], "z": v0["z"], "precizie": v0["precizie"], "raza": v0["raza"],
            "victime": [v["id"] for v in g], "victimeText": "", "multime": None, "multimeEstimata": False,
            "legaturaVictime": "moment derivat din registrul victimelor (nu apare ca atare în cronologie)",
        })
    evenimente.sort(key=lambda e: e["t"])
    print(f"momente derivate din registrul victimelor: {len(grupuri)} ({len(rest)} decedați)")
    print(f"momente-cheie cu victime legate: {sum(1 for e in cheie if e['victime'])}, "
          f"decedați legați: {sum(len(e['victime']) for e in cheie)}")

    with open(D / "surse.csv", encoding="utf-8") as f:
        surse = [{"id": r["id"], "autor": r["autor"], "titlu": r["titlu"], "an": r["an"], "url": r["url_sau_locatie"],
                  "licenta": r["licenta"], "tip": r["tip"]} for r in csv.DictReader(f)]

    OUT.mkdir(parents=True, exist_ok=True)
    rez = {"generat": datetime.now(timezone.utc).isoformat(timespec="minutes"),
           "evenimente": evenimente, "victime": victime, "surse": surse, "dispozitive": dispozitive(),
           "trepte": trepte()}
    print(f"dispozitive cu loc și oră: {len(rez['dispozitive'])}; evenimente cu mulțime: "
          f"{sum(1 for e in evenimente if e['multime'])}")
    anonimizeaza_raniti(rez, vi_rows)
    (OUT / "istorie.json").write_text(json.dumps(rez, ensure_ascii=False))

    ic = D / "cladiri_iconice.json"
    if ic.exists():
        app_ic = iconice(json.loads(ic.read_text(encoding="utf-8")))
        (OUT / "iconice_app.json").write_text(json.dumps(app_ic, ensure_ascii=False))
        print(f"clădiri iconice: {len(app_ic)} ({sum(len(b['corpuri']) for b in app_ic)} corpuri, "
              f"{sum(len(b['turnuri']) for b in app_ic)} turnuri, {sum(len(b['cupole']) for b in app_ic)} cupole)")

    cu = lambda L: sum(1 for e in L if e["x"] is not None)
    print(f"evenimente: {len(evenimente)} ({cu(evenimente)} cu coordonate); victime: {len(victime)} "
          f"({cu(victime)} cu coordonate; decedați numiți: {sum(1 for v in victime if v['nume'])}); surse: {len(surse)}")


if __name__ == "__main__":
    main()
