"""Verificarea automată a registrelor (victime, cronologie, dispozitive) față de sursele locale.

Nu modifică datele: scrie lista de probleme în cercetare/date/verificare_probleme.csv
și un rezumat pe ecran. Rulare (din rădăcina proiectului):
    /opt/anaconda3/envs/geo-arm/bin/python -I scripts/verificare/verifica_date.py

Verificări:
  C  citatul scurt apare în textul sursei (și la pagina citată)
  N  numele decedaților apare în sursa principală; vîrsta de lîngă nume = vîrsta din registru
  M  diferențe față de lista Mioc (deja notate în mioc_ref)
  D  dubluri (aceeași persoană de două ori; evenimente raportate de două ori)
  O  ore care n-au putut fi citite (aplicația le-ar pune la 12:00)
  G  coordonate: în afara orașului, departe de zona declarată, în interiorul unei clădiri
  L  legăturile victimă ↔ moment-cheie derivate automat, cu zone diferite
"""
from __future__ import annotations

import csv
import json
import math
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

RAD = Path(__file__).resolve().parents[2]
D = RAD / "cercetare" / "date"
TXT = RAD / "cercetare" / "text"
sys.path.insert(0, str(RAD / "scripts"))
from build_app_data import minute  # noqa: E402  (aceeași interpretare a orelor ca aplicația)

SURSE = [  # (prefix în cîmpul „sursa”, fișier text)
    ("Bălan", "Victimele-Revolutiei.txt"),
    ("Constantinescu 2009", "CONSTANTINESCU_Pacatul-originar-sacrificiul-fondator-revolutia-decembrie-89_vol-I_2009.txt"),
    ("Constantinescu, Revoluția de la Timișoara", "87420446-Revolutia-de-La-Timisoara.txt"),
    ("Rechizitoriu", "rechizitoriu_revolutie.txt"),
    ("Unitățile militare", "Unitatile-militare-ale-MApN-care-au-participat-la-represiune-in-Timisoara.txt"),
]


def norm(s: str) -> str:
    s = (s or "").replace("-\n", "").replace("­", "")
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


class Text:
    def __init__(self, f: str):
        brut = (TXT / f).read_text(encoding="utf-8")
        self.pagini = [norm(p) for p in brut.split("\f")]
        self.tot = " ".join(self.pagini)
        self.start = []
        k = 0
        for p in self.pagini:
            self.start.append(k)
            k += len(p) + 1

    def pagina(self, poz: int) -> int:
        lo = 0
        for i, s in enumerate(self.start):
            if s <= poz:
                lo = i
        return lo + 1  # indice de pagină PDF, de la 1


TEXTE: dict[str, Text] = {}


def text_pentru(sursa: str) -> Text | None:
    for pref, f in SURSE:
        if sursa.startswith(pref) or pref in sursa:
            if f not in TEXTE:
                TEXTE[f] = Text(f)
            return TEXTE[f]
    return None


def pagini_citate(sursa: str) -> list[int]:
    """„p. 27-28, 49, 85” → [27, 28, 49, 85]"""
    m = re.search(r"pp?\.\s*([\d\s,–-]+)", sursa)
    if not m:
        return []
    out = []
    for parte in re.split(r",", m.group(1)):
        nr = [int(x) for x in re.findall(r"\d+", parte)]
        if len(nr) == 2 and nr[0] <= nr[1] <= nr[0] + 20:
            out += list(range(nr[0], nr[1] + 1))
        else:
            out += nr
    return out


def gaseste_tolerant(t: "Text", b: str) -> int:
    """Potrivire tolerantă la OCR („pc” în loc de „pe”): fereastra cu ≥ 80 % din cuvintele citatului, în ordine apropiată."""
    cuv = b.split()
    if len(cuv) < 4:
        return -1
    ancore = [w for w in cuv if len(w) >= 5][:3] or cuv[:2]
    for m in re.finditer(re.escape(ancore[0]), t.tot):
        fer = t.tot[max(0, m.start() - 40): m.start() + len(b) + 80].split()
        if sum(1 for w in cuv if w in fer) >= 0.8 * len(cuv):
            return m.start()
    return -1


probleme: list[dict] = []


def problema(reg, id_, verif, grav, detaliu, sugestie=""):
    probleme.append({"registru": reg, "id": id_, "verificare": verif, "gravitate": grav,
                     "detaliu": detaliu, "sugestie": sugestie, "stare": "deschis"})


def citeste(n):
    with open(D / n, encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ----------------------------------------------------------------- C: citate
decalaje: dict[str, Counter] = defaultdict(Counter)
gasite: list[tuple] = []


def verifica_citat(reg, r, camp_sursa, camp_citat="citat_scurt"):
    sursa, citat = r[camp_sursa] or "", r[camp_citat] or ""
    if not citat.strip():
        return
    t = text_pentru(sursa)
    if not t:
        return
    bucati = [norm(b) for b in re.split(r"…|\.\.\.|\[[^\]]*\]", citat)]
    bucati = [b for b in bucati if len(b) >= 12]
    if not bucati:
        return
    pozitii, lipsa = [], []
    for b in bucati:
        p = t.tot.find(b)
        if p < 0 and len(b) > 60:  # încercare: început și sfîrșit separat (diferențe de OCR la mijloc)
            p1, p2 = t.tot.find(b[:40]), t.tot.find(b[-40:])
            p = p1 if p1 >= 0 else p2
            if p >= 0:
                problema(reg, r["id"], "C", "mică", f"citat găsit doar parțial în {sursa.split(',')[0]} (diferențe de transcriere)",
                         "compară cu sursa")
        if p < 0:
            p = gaseste_tolerant(t, b)
        (pozitii if p >= 0 else lipsa).append(p if p >= 0 else b)
    if lipsa:
        problema(reg, r["id"], "C", "medie", f"citatul nu apare în textul sursei ({sursa}): «{lipsa[0][:80]}…»",
                 "caută pasajul în sursă; poate fi parafrază, altă sursă sau altă pagină")
        return
    pcs = pagini_citate(sursa)
    if pcs:
        # același pasaj poate apărea de mai multe ori (note, liste): se alege apariția cea mai apropiată de pagina citată
        aparitii = [m.start() for m in re.finditer(re.escape(bucati[0][:40]), t.tot)] or pozitii[:1]
        pg = min((t.pagina(a) for a in aparitii), key=lambda x: min(abs(x - pc) for pc in pcs))
        decalaje[sursa.split(",")[0].split(" p")[0]][pg - pcs[0]] += 1
        gasite.append((reg, r["id"], sursa, pcs, pg))


# ----------------------------------------------------------------- încărcare
vic = citeste("registru_victime_geo.csv")
cro = citeste("cronologie_geo.csv")
dis = citeste("dispozitive_forte_geo.csv")

for r in vic:
    verifica_citat("victime", r, "sursa_principala")
for r in cro:
    verifica_citat("cronologie", r, "sursa")
for r in dis:
    verifica_citat("dispozitive", r, "sursa")

# pagina: decalajul obișnuit al fiecărei surse (pagina tipărită vs. pagina PDF); abaterile mari sînt semnalate
for reg, id_, sursa, pcs, pg in gasite:
    cheie = sursa.split(",")[0].split(" p")[0]
    obisnuit = decalaje[cheie].most_common(1)[0][0]
    if all(abs((pg - pc) - obisnuit) > 1 for pc in pcs):
        problema(reg, id_, "C", "mică", f"citatul e la pagina {pg - obisnuit} (după numerotarea cărții), nu la p. {', '.join(map(str, pcs))} ({sursa})",
                 f"corectează pagina în «sursa»: p. {pg - obisnuit}")

# ----------------------------------------------------------------- N: nume și vîrste
balan = text_pentru("Bălan")
for r in vic:
    if not r["statut"].startswith("decedat") or not r["nume"].strip():
        continue
    n, p = norm(r["nume"]), norm(r["prenume"])
    variante = [f"{n} {p}", f"{p} {n}"] + ([f"{n} {p.split()[0]}", f"{p.split()[0]} {n}"] if p else [])
    poz = next((balan.tot.find(v) for v in variante if v and balan.tot.find(v) >= 0), -1)
    if poz < 0:
        alte = [f for f in (text_pentru(s) for s, _ in SURSE[1:]) if f and any(v in f.tot for v in variante)]
        problema("victime", r["id"], "N", "medie" if not alte else "mică",
                 f"numele «{r['prenume']} {r['nume']}» nu apare în Bălan" + (" (apare în altă sursă)" if alte else " și nici în celelalte surse locale"),
                 "verifică ortografia numelui")
        continue
    # vîrsta în preajma numelui (primele 250 de caractere după fiecare apariție)
    if r["varsta"]:
        varste = set()
        for m in re.finditer(re.escape(variante[0]) + "|" + re.escape(variante[1]), balan.tot):
            fer = balan.tot[m.end():m.end() + 90]
            for a in re.finditer(r"\b(\d{1,2}) (?:de )?ani\b", fer):
                if not re.search(r"(ultimii|ultimele|timp de|peste|dupa|pentru|inca|la) $", fer[:a.start()]):
                    varste.add(int(a.group(1)))
        if varste and int(float(r["varsta"])) not in varste:
            problema("victime", r["id"], "N", "medie",
                     f"vîrsta din registru ({r['varsta']}) diferă de cea de lîngă nume în Bălan ({', '.join(map(str, sorted(varste)))})",
                     "verifică vîrsta în sursă")

# ----------------------------------------------------------------- M: diferențe față de lista Mioc
for r in vic:
    m = re.search(r"\[dif\.:([^\]]*)\]", r["mioc_ref"] or "")
    if m:
        problema("victime", r["id"], "M", "mică", f"diferență față de lista Mioc: {m.group(1).strip()}", "decide care variantă e corectă")
    if r["statut"].startswith("decedat") and r["nume"] and r["in_lista_mioc"] in ("nu", ""):
        problema("victime", r["id"], "M", "medie", f"decedatul «{r['prenume']} {r['nume']}» nu apare în lista Mioc", "verifică identitatea")

# ----------------------------------------------------------------- D: dubluri
nume = defaultdict(list)
for r in vic:
    if r["nume"].strip() and r["statut"] != "martor":
        nume[(norm(r["nume"]), norm(r["prenume"]))].append(r)
for (n, p), lst in nume.items():
    if len(lst) > 1:
        st = ", ".join(f"{x['id']} ({x['statut']}, {x['data']})" for x in lst)
        problema("victime", lst[0]["id"], "D", "mare" if sum(x["statut"].startswith("decedat") for x in lst) > 1 else "medie",
                 f"aceeași persoană de {len(lst)} ori: {st}", "unește rîndurile sau notează de ce sînt diferite")


def xz(r):
    try:
        return float(r["E_3844"]), float(r["N_3844"])
    except (ValueError, TypeError):
        return None


def jaccard(a, b):
    A, B = set(norm(a).split()), set(norm(b).split())
    return len(A & B) / max(1, len(A | B))


for i, a in enumerate(cro):
    ta, pa = minute(a["data"], a["ora_start"])[0], xz(a)
    for b in cro[i + 1:]:
        tb, pb = minute(b["data"], b["ora_start"])[0], xz(b)
        if ta is None or tb is None or abs(ta - tb) > 45:
            continue
        aproape = pa and pb and math.dist(pa, pb) < 200
        if (aproape or a["loc_toponim_1989"] == b["loc_toponim_1989"]) and jaccard(a["descriere"], b["descriere"]) > 0.35:
            problema("cronologie", f"{a['id']}+{b['id']}", "D", "mică",
                     f"posibil același moment, raportat de două ori ({a['data']} {a['ora_start']} / {b['ora_start']}, {a['loc_toponim_1989'][:40]})",
                     "păstrează unul și trece cealaltă sursă la «surse suplimentare»")

# ----------------------------------------------------------------- O: ore necitite
for reg, rows, camp in (("victime", vic, "ora"), ("cronologie", cro, "ora_start")):
    for r in rows:
        t, txt, exacta = minute(r["data"], r[camp])
        if t is None:
            inc = (r.get("incertitudini") or "").lower()
            if not r["data"].strip() and re.search(r"dat[aăe].{0,30}(necunoscut|nedeclarat|nu e precizat|fără)|fără dată|perioada", inc):
                problema(reg, r["id"], "O", "mică", "fără dată în sursă (notat în «incertitudini»); rîndul nu apare pe hartă, doar în totaluri",
                         "nimic de făcut, dacă e corect")
            else:
                problema(reg, r["id"], "O", "mare", f"data «{r['data']}» nu poate fi citită", "corectează data (AAAA-LL-ZZ)")
        elif not exacta and t % 1440 == 12 * 60 and r[camp].strip():
            problema(reg, r["id"], "O", "medie", f"ora «{r[camp]}» nu a fost recunoscută; aplicația o pune la 12:00",
                     "adaugă o oră aproximativă (ex. „~19:00”) sau o expresie recunoscută (seara, noaptea…)")

# ----------------------------------------------------------------- G: coordonate
try:
    import geopandas as gpd
    import shapely
    cl = gpd.read_file(RAD / "date" / "oras1989.gpkg", layer="cladiri_1989")
    cl = cl[cl["status_1989"].isin(["probabil", "necunoscut", "confirmat"])]
    idx = cl.sindex
except Exception as e:  # noqa: BLE001
    print("fără verificarea clădirilor:", e, file=sys.stderr)
    cl = None

EXT = (199600, 473000, 214300, 486500)
pe_zona = defaultdict(list)
for r in vic:
    p = xz(r)
    if p and r["zona_balan"]:
        pe_zona[r["zona_balan"]].append(p)
med = {z: (sorted(x for x, _ in ps)[len(ps) // 2], sorted(y for _, y in ps)[len(ps) // 2]) for z, ps in pe_zona.items() if len(ps) >= 3}
# prag: 900 m sau de 3 ori distanța mediană a zonei (străzile lungi, ca Calea Aradului, sînt întinse)
prag_zona = {z: max(900, 3 * sorted(math.dist(p, med[z]) for p in pe_zona[z])[len(pe_zona[z]) // 2]) for z in med}
for reg, rows in (("victime", vic), ("cronologie", cro), ("dispozitive", dis)):
    for r in rows:
        p = xz(r)
        if not p:
            continue
        if not (EXT[0] <= p[0] <= EXT[2] and EXT[1] <= p[1] <= EXT[3]):
            problema(reg, r["id"], "G", "mare", "coordonate în afara orașului", "verifică geocodarea")
        if reg == "victime" and r["zona_balan"] in med:
            d = math.dist(p, med[r["zona_balan"]])
            if d > prag_zona[r["zona_balan"]]:
                problema(reg, r["id"], "G", "medie", f"la {d:.0f} m de celelalte victime din zona «{r['zona_balan']}»",
                         "verifică locul sau zona")
        if reg == "victime" and r["precizie_loc"] == "exact" and cl is not None:
            pt = shapely.Point(p)
            if any(cl.geometry.iloc[i].contains(pt) for i in idx.query(pt)):
                problema(reg, r["id"], "G", "mică", "punct «exact» în interiorul unei clădiri (ar putea fi corect: balcon, curte, interior)",
                         "verifică dacă victima era în clădire")

# ----------------------------------------------------------------- L: legături derivate
ist = json.loads((RAD / "app" / "public" / "data" / "istorie.json").read_text(encoding="utf-8"))
zone_v = {r["id"]: r["zona_balan"] for r in vic}
for e in ist["evenimente"]:
    for vid in e.get("victime", []):
        zv = zone_v.get(vid, "")
        comune = {w[:4] for w in norm(zv).split() if len(w) >= 5} & {w[:4] for w in norm(e["zona"]).split() if len(w) >= 5}
        if zv and e["zona"] and not (comune - {"piat", "cale", "stra", "adia", "cent", "timi"}):
            problema("legaturi", f"{e['id']}→{vid}", "L", "mică",
                     f"victimă din zona «{zv}» legată automat de momentul din zona «{e['zona']}»", "confirmă sau scoate legătura")

# ----------------------------------------------------------------- decizii (cercetare/date/verificare_decizii.csv)
# cheia: registru + id + verificare + începutul detaliului; deciziile tale rămîn la fiecare rulare
decizii = {}
fd = D / "verificare_decizii.csv"
if fd.exists():
    with open(fd, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            decizii[(r["registru"], r["id"], r["verificare"], r["detaliu_incepe"])] = r
for p in probleme:
    for (reg, id_, v, inc), r in decizii.items():
        if p["registru"] == reg and p["id"] == id_ and p["verificare"] == v and p["detaliu"].startswith(inc):
            p["stare"] = r["stare"]
            p["sugestie"] = (r["nota"] + " · " if r["nota"] else "") + p["sugestie"]

# ----------------------------------------------------------------- ieșire
ord_g = {"mare": 0, "medie": 1, "mică": 2}
probleme.sort(key=lambda p: (ord_g[p["gravitate"]], p["verificare"], p["registru"], p["id"]))
for i, p in enumerate(probleme, 1):
    p["nr"] = f"P{i:03d}"
cols = ["nr", "registru", "id", "verificare", "gravitate", "detaliu", "sugestie", "stare"]
with open(D / "verificare_probleme.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols, lineterminator="\n")
    w.writeheader()
    w.writerows({k: p[k] for k in cols} for p in probleme)

print(f"probleme: {len(probleme)}")
print(" pe gravitate:", dict(Counter(p["gravitate"] for p in probleme)))
print(" pe verificare:", dict(Counter(p["verificare"] for p in probleme)))
print(" pe registru:", dict(Counter(p["registru"] for p in probleme)))
print(" decalaj pagini (PDF − carte), cel mai des:", {k: v.most_common(2) for k, v in decalaje.items()})
tot = sum(1 for rows in (vic, cro, dis) for r in rows if (r.get("citat_scurt") or "").strip())
print(f" citate verificate: {tot}; negăsite: {sum(1 for p in probleme if p['verificare'] == 'C' and p['gravitate'] == 'medie')}")
