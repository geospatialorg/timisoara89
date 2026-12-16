#!/usr/bin/env python3
"""Construiește orașul din 1989 (straturile de bază) din OSM + Overture, cu un prim filtru
automat pentru ce NU exista în decembrie 1989.

Strategia „scădere, nu adunare” (PLAN §4.1): pornim de la ce există azi și eliminăm
ce s-a construit după 1989. Filtrul automat e doar o primă trecere; verificarea finală
se face pe KH-9 / DTM 1991 / planuri vechi, în QGIS, pe stratul `cladiri_1989`.

Dovezi folosite automat pentru fiecare clădire:
  * OSM: start_date / building:start_date / construction_date; building=construction;
  * tip și nume (mall, hipermarket, benzinărie, lanțuri comerciale apărute după 1990);
  * WSF Evolution (DLR, Landsat 30 m): anul în care pixelul apare construit (1985–2015).
    1985 înseamnă „construit pînă în 1985”. Măsurăm, într-un tampon de 30 m în jurul
    amprentei, ce parte din pixeli era construită pînă în 1989 și ce parte a apărut după.

status_1989:
  probabil            dovezile automate spun că exista (WSF vechi, fără semne de modernitate)
  necunoscut          dovezi amestecate sau lipsă (ex. pixeli neconstruiți în WSF)
  suspect_modern      WSF arată construire după 1989 sau tipul/numele sugerează asta
  construit_dupa_1989 an de construcție ≥ 1990 în OSM, sau în construcție azi
  confirmat           (doar manual, după verificarea pe surse vechi)

Rulare (din rădăcina proiectului, mediul conda geo-arm):
  /opt/anaconda3/envs/geo-arm/bin/python -I scripts/oras1989/construieste_oras.py \
      --pbf /cale/romania-latest.osm.pbf
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from osgeo import gdal
from shapely.geometry import LineString, MultiPolygon, Polygon

gdal.UseExceptions()

BBOX_WGS84 = (21.13, 45.69, 21.33, 45.82)  # xmin ymin xmax ymax
CRS = "EPSG:3844"
ORIGINE = (206586.0, 479616.0)  # Piața Operei, Stereo 70 (vezi app/src/core/coords.ts)
ALT_ORIGINE = 89.16

STATUS = ["probabil", "necunoscut", "suspect_modern", "construit_dupa_1989", "confirmat"]
COD_STATUS = {s: i for i, s in enumerate(STATUS)}

# Lanțuri și tipuri apărute în România după 1990 (doar ca indiciu, nu dovadă).
LANTURI_NOI = re.compile(
    r"\b(kaufland|lidl|penny|profi|mega ?image|carrefour|auchan|metro|selgros|dedeman|hornbach|"
    r"leroy|brico|praktiker|iulius|shopping city|decathlon|ikea|jysk|mcdonald|kfc|omv|mol|lukoil|"
    r"rompetrol|petrom|dm drogerie|altex|flanco|emag|mall|plaza|business (center|centre|park)|"
    r"office|tower|residence|rezidential|rezidențial|city center|openville|isho|ubc|"
    r"hotel ibis|novotel|radisson|nh |hilton|vivo|aqua|sun plaza)\b",
    re.I,
)
TIPURI_NOI = {"supermarket", "mall", "doityourself", "car", "fuel", "car_wash", "electronics", "furniture"}
CLADIRI_NOI = {"construction"}

LATIME_STRADA = {  # metri, carosabil + trotuare (aproximativ)
    "motorway": 22, "trunk": 18, "primary": 18, "secondary": 15, "tertiary": 12,
    "unclassified": 8, "residential": 9, "living_street": 7, "pedestrian": 8,
    "service": 5, "primary_link": 9, "secondary_link": 8, "tertiary_link": 7, "trunk_link": 9,
    "motorway_link": 9, "road": 7,
}
CLASA_STRADA = {"motorway": 3, "trunk": 3, "primary": 3, "secondary": 2, "tertiary": 2,
                "pedestrian": 1, "residential": 1, "living_street": 1, "unclassified": 1,
                "service": 0, "road": 1}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------------------------------------------------------------- OSM
def extrage_osm(pbf: Path, out_gpkg: Path, gdal_bin: str):
    if out_gpkg.exists():
        return
    log("extrag OSM din", pbf)
    xmin, ymin, xmax, ymax = BBOX_WGS84
    subprocess.run([f"{gdal_bin}/ogr2ogr", "-f", "GPKG", str(out_gpkg), str(pbf),
                    "-spat", str(xmin), str(ymin), str(xmax), str(ymax),
                    "--config", "OSM_USE_CUSTOM_INDEXING", "NO",
                    "points", "lines", "multipolygons"], check=True)


HSTORE = re.compile(r'"((?:[^"\\]|\\.)*)"=>"((?:[^"\\]|\\.)*)"')


def taguri(other: str | None) -> dict:
    if not other or not isinstance(other, str):
        return {}
    return {k: v.replace('\\"', '"') for k, v in HSTORE.findall(other)}


def an_din(text: str | None) -> int | None:
    if not text or not isinstance(text, str):
        return None
    m = re.search(r"(1[5-9]\d\d|20\d\d)", text)
    return int(m.group(1)) if m else None


# ---------------------------------------------------------------- rastere
class Raster:
    def __init__(self, path: Path):
        ds = gdal.Open(str(path))
        self.a = ds.GetRasterBand(1).ReadAsArray()
        self.gt = ds.GetGeoTransform()
        self.srs = ds.GetProjection()

    def pixeli(self, x, y):
        c = ((np.asarray(x) - self.gt[0]) / self.gt[1]).astype(int)
        r = ((np.asarray(y) - self.gt[3]) / self.gt[5]).astype(int)
        ok = (r >= 0) & (r < self.a.shape[0]) & (c >= 0) & (c < self.a.shape[1])
        return r, c, ok

    def bilinear(self, x, y):
        fx = (np.asarray(x) - self.gt[0]) / self.gt[1] - 0.5
        fy = (np.asarray(y) - self.gt[3]) / self.gt[5] - 0.5
        x0 = np.clip(np.floor(fx).astype(int), 0, self.a.shape[1] - 2)
        y0 = np.clip(np.floor(fy).astype(int), 0, self.a.shape[0] - 2)
        tx = np.clip(fx - x0, 0, 1); ty = np.clip(fy - y0, 0, 1)
        a = self.a
        return ((a[y0, x0] * (1 - tx) + a[y0, x0 + 1] * tx) * (1 - ty)
                + (a[y0 + 1, x0] * (1 - tx) + a[y0 + 1, x0 + 1] * tx) * ty)


def statistici_wsf(geoms_wgs: gpd.GeoSeries, wsf: Raster, tampon_px: float = 1.0):
    """Pentru fiecare geometrie (WGS84): fracțiunea de pixeli WSF construiți pînă în 1989,
    după 1989 și neconstruiți, în amprenta extinsă cu ~1 pixel."""
    px = wsf.gt[1]
    buf = geoms_wgs.buffer(px * tampon_px)
    b = buf.bounds.values
    vechi = np.zeros(len(buf)); nou = np.zeros(len(buf)); gol = np.zeros(len(buf)); an_med = np.zeros(len(buf))
    for i, g in enumerate(buf.values):
        xmin, ymin, xmax, ymax = b[i]
        c0 = int((xmin - wsf.gt[0]) / px); c1 = int((xmax - wsf.gt[0]) / px) + 1
        r0 = int((ymax - wsf.gt[3]) / wsf.gt[5]); r1 = int((ymin - wsf.gt[3]) / wsf.gt[5]) + 1
        cc, rr = np.meshgrid(np.arange(c0, c1), np.arange(r0, r1))
        xs = wsf.gt[0] + (cc + 0.5) * px; ys = wsf.gt[3] + (rr + 0.5) * wsf.gt[5]
        inside = shapely.contains_xy(g, xs, ys)
        if not inside.any():
            c = shapely.centroid(g)
            r, cidx, ok = wsf.pixeli([c.x], [c.y])
            vals = wsf.a[r[ok], cidx[ok]]
        else:
            rr_i, cc_i = rr[inside], cc[inside]
            ok = (rr_i >= 0) & (rr_i < wsf.a.shape[0]) & (cc_i >= 0) & (cc_i < wsf.a.shape[1])
            vals = wsf.a[rr_i[ok], cc_i[ok]]
        n = max(len(vals), 1)
        vechi[i] = np.sum((vals > 0) & (vals <= 1989)) / n
        nou[i] = np.sum(vals >= 1990) / n
        gol[i] = np.sum(vals == 0) / n
        construite = vals[vals > 0]
        an_med[i] = np.median(construite) if len(construite) else 0
    return vechi, nou, gol, an_med


# ---------------------------------------------------------------- clădiri
def cladiri(overture_pq: Path, osm_gpkg: Path, wsf: Raster) -> gpd.GeoDataFrame:
    log("citesc Overture")
    ov = gpd.read_parquet(overture_pq)
    if ov.crs is None:
        ov = ov.set_crs("EPSG:4326")
    ov = ov.rename(columns={"height": "height_ov", "id": "id_ov"})
    ov = ov[~ov["is_underground"].fillna(False).astype(bool)].copy()
    ov["sursa_geom"] = ov["surse_dataset"].map(lambda l: l[0] if l is not None and len(l) else "?")
    rec = ov["surse_record"].map(lambda l: l[0] if l is not None and len(l) else "")
    ov["osm_tip"] = rec.str.extract(r"^([wr])")[0].map({"w": "way", "r": "relation"})
    ov["osm_id"] = pd.to_numeric(rec.str.extract(r"^[wr](\d+)")[0], errors="coerce")

    log("citesc tag-urile OSM ale clădirilor")
    mp = gpd.read_file(osm_gpkg, layer="multipolygons", columns=["osm_id", "osm_way_id", "name", "building", "amenity", "shop", "other_tags"], ignore_geometry=True)
    mp = mp[mp["building"].notna()].copy()
    mp["tip_osm"] = np.where(mp["osm_way_id"].notna(), "way", "relation")
    mp["id_osm"] = pd.to_numeric(mp["osm_way_id"].fillna(mp["osm_id"]), errors="coerce")
    tg = mp["other_tags"].map(taguri)
    for k in ["start_date", "building:start_date", "construction_date", "height", "building:levels",
              "roof:shape", "historic", "heritage", "ref:LMI", "brand", "operator", "religion", "building:material"]:
        mp[k] = tg.map(lambda d, k=k: d.get(k))
    mp = mp.drop(columns=["other_tags", "osm_id", "osm_way_id"]).drop_duplicates(["tip_osm", "id_osm"])
    ov = ov.merge(mp, how="left", left_on=["osm_tip", "osm_id"], right_on=["tip_osm", "id_osm"])

    log("WSF pentru", len(ov), "clădiri")
    v, n, g, a = statistici_wsf(ov.geometry, wsf)
    ov["wsf_vechi"] = v.round(2); ov["wsf_nou"] = n.round(2); ov["wsf_gol"] = g.round(2); ov["wsf_an_median"] = a.astype(int)

    ov = ov.to_crs(CRS)
    ov["arie_m2"] = ov.geometry.area.round(1)

    # ---- status 1989
    an = pd.concat([ov[c].map(an_din) for c in ["start_date", "building:start_date", "construction_date"]], axis=1).min(axis=1)
    ov["an_osm"] = an
    text = (ov["nume"].fillna("") + " " + ov["name"].fillna("") + " " + ov["brand"].fillna("") + " " + ov["operator"].fillna(""))
    lant = text.str.contains(LANTURI_NOI)
    tip_nou = ov["shop"].isin(TIPURI_NOI) | ov["amenity"].isin({"fuel", "car_wash"}) | ov["building"].isin(CLADIRI_NOI)

    status = np.full(len(ov), "necunoscut", dtype=object)
    motiv = np.full(len(ov), "", dtype=object)
    wv, wn = ov["wsf_vechi"].values, ov["wsf_nou"].values

    m_prob = (wv >= 0.5) & (wn < 0.3)
    status[m_prob] = "probabil"; motiv[m_prob] = "WSF: zonă construită pînă în 1989"
    m_vechi_osm = an.notna() & (an < 1990)
    status[m_vechi_osm.values] = "probabil"; motiv[m_vechi_osm.values] = "OSM: an construcție < 1990"

    m_susp_wsf = (wn >= 0.5) & (wv < 0.25) & ~m_vechi_osm.values
    status[m_susp_wsf] = "suspect_modern"; motiv[m_susp_wsf] = "WSF: zonă construită după 1989"
    m_susp_tip = (lant | tip_nou).values & ~m_vechi_osm.values
    status[m_susp_tip] = "suspect_modern"
    motiv[m_susp_tip] = np.where(motiv[m_susp_tip] == "", "tip/nume de după 1990", motiv[m_susp_tip] + "; tip/nume de după 1990")

    m_nou = (an >= 1990).values | (ov["building"] == "construction").values
    status[m_nou] = "construit_dupa_1989"; motiv[m_nou] = "OSM: an construcție ≥ 1990 sau în construcție"

    m_gol = (status == "necunoscut") & (ov["wsf_gol"].values >= 0.7)
    motiv[m_gol] = "WSF: pixeli neconstruiți (clădire mică sau inexistentă)"
    m_amest = (status == "necunoscut") & (motiv == "")
    motiv[m_amest] = "WSF: dovezi amestecate"
    ov["status_1989"] = status; ov["motiv_status"] = motiv

    # ---- înălțimi (fără DSM: doar OSM / Overture / estimare după tip)
    h_osm = pd.to_numeric(ov["height"].astype(str).str.replace(",", ".").str.extract(r"([\d.]+)")[0], errors="coerce")
    lv = pd.to_numeric(ov["building:levels"].astype(str).str.extract(r"([\d.]+)")[0], errors="coerce")
    h_ov = pd.to_numeric(ov["height_ov"], errors="coerce")
    nf_ov = pd.to_numeric(ov["num_floors"], errors="coerce")
    istoric = ov["historic"].notna() | ov["ref:LMI"].notna() | ov["heritage"].notna()
    h_niv = np.where(istoric, 4.0, 3.0)
    h = h_osm.copy(); src = pd.Series(np.where(h.notna(), "osm:height", ""), index=ov.index)
    m = h.isna() & lv.notna(); h[m] = lv[m] * h_niv[m] + 1.0; src[m] = "osm:levels"
    m = h.isna() & h_ov.notna(); h[m] = h_ov[m]; src[m] = "overture:height"
    m = h.isna() & nf_ov.notna(); h[m] = nf_ov[m] * 3.0 + 1.0; src[m] = "overture:num_floors"
    b = ov["building"].fillna("")
    a_ = ov["arie_m2"]
    est = np.select(
        [b.isin(["garage", "garages", "shed", "kiosk", "carport", "roof", "hut"]),
         b.isin(["house", "detached", "semidetached_house", "terrace", "bungalow"]),
         b.isin(["apartments", "residential"]) & (a_ > 600),
         b.isin(["industrial", "warehouse", "hangar"]),
         b.isin(["church", "cathedral", "chapel"]),
         a_ < 60, a_ < 250, a_ < 900],
        [3.0, 7.0, 15.0, 9.0, 14.0, 3.5, 7.0, 10.0], 13.0)
    m = h.isna(); h[m] = est[m]; src[m] = "estimat:tip+arie"
    ov["inaltime_m"] = h.clip(2.5, 120).round(1); ov["inaltime_sursa"] = src
    return ov


# ---------------------------------------------------------------- linii (străzi, căi ferate, ape)
def linii_osm(osm_gpkg: Path):
    ln = gpd.read_file(osm_gpkg, layer="lines")
    tg = ln["other_tags"].map(taguri)
    for k in ["start_date", "bridge", "tunnel", "layer", "area", "service", "old_name", "name:ro", "construction"]:
        ln[k] = tg.map(lambda d, k=k: d.get(k))
    return ln.to_crs(CRS)


def statistici_wsf_linii(geoms_3844: gpd.GeoSeries, wsf: Raster):
    g = geoms_3844.to_crs("EPSG:4326")
    vechi = np.zeros(len(g)); nou = np.zeros(len(g))
    for i, geom in enumerate(g.values):
        L = geom.length
        if L == 0:
            continue
        d = np.linspace(0, L, max(int(L / 0.0002), 2))
        pts = shapely.line_interpolate_point(geom, d)
        r, c, ok = wsf.pixeli(shapely.get_x(pts), shapely.get_y(pts))
        vals = wsf.a[r[ok], c[ok]]
        # vecinătate 3×3: drumurile apar rar ca „construite” în WSF, dar clădirile din jur da
        rr = np.clip(np.concatenate([r[ok] + dr for dr in (-1, 0, 1) for _ in (-1, 0, 1)]), 0, wsf.a.shape[0] - 1)
        cc = np.clip(np.concatenate([c[ok] + dc for _ in (-1, 0, 1) for dc in (-1, 0, 1)]), 0, wsf.a.shape[1] - 1)
        vals = wsf.a[rr, cc]
        n = max(len(vals), 1)
        vechi[i] = np.sum((vals > 0) & (vals <= 1989)) / n
        nou[i] = np.sum(vals >= 1990) / n
    return vechi, nou


# ---------------------------------------------------------------- toponimie
def normalizeaza(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower()).encode("ascii", "ignore").decode()
    s = s.replace("ş", "s").replace("ţ", "t")
    s = re.sub(r"[\.,\"'„”]", " ", s)
    pref = {r"^(bulevardul|bd|b-dul|blvd)\s+": "bd ", r"^(strada|str)\s+": "str ", r"^(piata|p-ta|pta)\s+": "piata ",
            r"^(calea|cal)\s+": "calea ", r"^(splaiul|spl)\s+": "splaiul ", r"^(aleea|al)\s+": "aleea ",
            r"^(intrarea|intr)\s+": "intrarea ", r"^(pasajul)\s+": "pasajul "}
    s = re.sub(r"\s+", " ", s).strip()
    for k, v in pref.items():
        s = re.sub(k, v, s)
    return s


# Nume sigur de după 1989 (fără echivalent cunoscut în tabelul de toponimie): nu se afișează pe harta din 1989.
# Străzile „Martir …” poartă numele victimelor din decembrie 1989 (sau ale martirilor anticomuniști), date după 1990.
ANACRONIC = re.compile(r"\bMartir|Sens giratoriu|Consiliul Europei|Plaza\b|Pumptrack|Hornbach|\bMall\b|Shopping|Iulius (Mall|Town)|"
                       r"Kaufland|Lidl|Carrefour|Auchan|Dedeman|Revoluției din 1989", re.I)


def nume_afisat(s: str | None) -> str | None:
    """Forma scurtă pentru hartă: fără adnotări, cu abrevierile planurilor vechi."""
    if not s or not isinstance(s, str):
        return None
    if ANACRONIC.search(s):
        return None
    if s.lower().startswith("necunoscut"):
        return None
    if " / " in s:
        parti = s.split(" / ")
        s = next((p for p in parti if "uzual" in p), parti[0])
    s = re.sub(r"\s*\([^)]*\)", "", s)
    s = re.split(r"\s+[–+]\s+", s)[0].strip()
    abrev = [(r"^Strada\s+", "Str. "), (r"^Bulevardul\s+", "Bd. "), (r"^Splaiul\s+", "Spl. "), (r"^Aleea\s+", "Al. "),
             (r"^Intrarea\s+", "Intr. "), (r"^str\.\s*", "Str. "), (r"^bd\.\s*", "Bd. "), (r"^calea\s+", "Calea "),
             (r"^piața\s+", "Piața "), (r"^podul\s+", "Podul "), (r"^spl\.\s*", "Spl. ")]
    for a, b in abrev:
        s = re.sub(a, b, s)
    return s[:1].upper() + s[1:] if s else None


def harta_toponime(csv_path: Path) -> dict:
    d = {}
    with open(csv_path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["denumire_actuala"] and r["denumire_1989"]:
                d.setdefault(normalizeaza(r["denumire_actuala"]), r["denumire_1989"])
    return d


# ---------------------------------------------------------------- pachete binare
def scrie_pachet(baza: Path, nr: int, tablouri: dict[str, np.ndarray], **extra):
    tip = {np.dtype("uint8"): "u8", np.dtype("uint16"): "u16", np.dtype("uint32"): "u32",
           np.dtype("int32"): "i32", np.dtype("float32"): "f32"}
    meta = {"format": "pachet1", "nr": int(nr), "tablouri": {}, **extra}
    off = 0
    with open(f"{baza}.bin", "wb") as f:
        for nume, arr in tablouri.items():
            arr = np.ascontiguousarray(arr)
            f.write(arr.tobytes())
            meta["tablouri"][nume] = {"tip": tip[arr.dtype], "offset": off, "lungime": int(arr.size)}
            off += arr.nbytes
            pad = (-off) % 4
            if pad:
                f.write(b"\0" * pad); off += pad
    Path(f"{baza}.json").write_text(json.dumps(meta, ensure_ascii=False))


def poligoane_in_pachet(geoms) -> tuple[dict[str, np.ndarray], np.ndarray]:
    """Un element de pachet = un poligon simplu (primul inel e exteriorul, restul găuri).
    Multipoligoanele se despart; al doilea rezultat spune din ce geometrie vine fiecare element."""
    feat_inel = [0]; inel_vert = [0]; xy = []; src = []
    for i, g in enumerate(geoms):
        if g is None or g.is_empty:
            continue
        polys = list(g.geoms) if isinstance(g, MultiPolygon) else [g]
        for p in polys:
            if p.geom_type != "Polygon" or p.is_empty:
                continue
            p = shapely.geometry.polygon.orient(p, sign=1.0)
            for ring in [p.exterior, *p.interiors]:
                c = np.asarray(ring.coords)[:-1]
                if len(c) < 3:
                    continue
                xy.append(np.column_stack([c[:, 0] - ORIGINE[0], -(c[:, 1] - ORIGINE[1])]))
                inel_vert.append(inel_vert[-1] + len(c))
            feat_inel.append(len(inel_vert) - 1)
            src.append(i)
    xy = np.concatenate(xy).astype(np.float32).ravel() if xy else np.zeros(0, np.float32)
    return ({"featInel": np.array(feat_inel, np.uint32), "inelVert": np.array(inel_vert, np.uint32), "xy": xy},
            np.array(src, dtype=np.int64))


def linii_in_pachet(geoms) -> dict[str, np.ndarray]:
    feat_vert = [0]; xy = []
    for g in geoms:
        parts = list(g.geoms) if hasattr(g, "geoms") else [g]
        for p in parts:
            c = np.asarray(p.coords)
            xy.append(np.column_stack([c[:, 0] - ORIGINE[0], -(c[:, 1] - ORIGINE[1])]))
            feat_vert.append(feat_vert[-1] + len(c))
    return {"featVert": np.array(feat_vert, np.uint32), "xy": np.concatenate(xy).astype(np.float32).ravel()}


def curata_poligoane(gs: gpd.GeoSeries, simplifica: float = 0.0) -> gpd.GeoSeries:
    gs = gs.make_valid()
    gs = gs.map(lambda g: g if g.geom_type in ("Polygon", "MultiPolygon") else
                (MultiPolygon([p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]) if hasattr(g, "geoms") else None))
    if simplifica:
        gs = gs.simplify(simplifica, preserve_topology=True)
    return gs


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pbf", required=True)
    ap.add_argument("--overture", default="date/overture/overture_cladiri_timisoara.parquet")
    ap.add_argument("--wsf", default="date/wsf/wsf_evolution_timisoara.tif")
    ap.add_argument("--teren", default="date/dem/copdem30_timisoara_3844_25m_teren.tif")
    ap.add_argument("--toponimie", default="cercetare/date/toponimie_1989_azi.csv")
    ap.add_argument("--osm-gpkg", default="date/osm/osm_timisoara.gpkg")
    ap.add_argument("--out-gpkg", default="date/oras1989.gpkg")
    ap.add_argument("--app-out", default="app/public/data/oras")
    a = ap.parse_args()
    gdal_bin = str(Path(sys.prefix) / "bin")

    osm_gpkg = Path(a.osm_gpkg); osm_gpkg.parent.mkdir(parents=True, exist_ok=True)
    extrage_osm(Path(a.pbf), osm_gpkg, gdal_bin)
    wsf = Raster(Path(a.wsf)); teren = Raster(Path(a.teren))
    app = Path(a.app_out); app.mkdir(parents=True, exist_ok=True)
    out = Path(a.out_gpkg)
    if out.exists():
        out.unlink()

    # ---------- clădiri
    ov = cladiri(Path(a.overture), osm_gpkg, wsf)
    ov["geometry"] = curata_poligoane(ov.geometry)
    ov = ov[ov.geometry.notna() & ~ov.geometry.is_empty].copy()
    c = ov.geometry.representative_point()
    ov["alt_baza_m"] = teren.bilinear(c.x.values, c.y.values).round(2)
    ov = ov.reset_index(drop=True)
    ov["id"] = np.arange(1, len(ov) + 1)
    col = ["id", "id_overture", "sursa_geom", "osm_tip", "osm_id", "nume_osm", "building", "amenity", "shop",
           "historic", "ref:LMI", "an_osm", "start_date", "inaltime_m", "inaltime_sursa", "building:levels",
           "arie_m2", "alt_baza_m", "wsf_vechi", "wsf_nou", "wsf_gol", "wsf_an_median",
           "status_1989", "motiv_status", "verificat_de", "sursa_validarii", "geometry"]
    ov["id_overture"] = ov["id_ov"]
    ov["nume_osm"] = ov["name"].fillna(ov["nume"])
    ov["verificat_de"] = None; ov["sursa_validarii"] = None
    cl = gpd.GeoDataFrame(ov[[c_ for c_ in col if c_ in ov.columns]], geometry="geometry", crs=CRS)
    cl.to_file(out, layer="cladiri_1989", driver="GPKG")
    log("clădiri:", cl["status_1989"].value_counts().to_dict())

    cp = cl.geometry.representative_point()
    tab, src = poligoane_in_pachet(cl.geometry.values)
    tab.update({
        "h": cl["inaltime_m"].values.astype(np.float32)[src],
        "baza": (cl["alt_baza_m"].values - ALT_ORIGINE).astype(np.float32)[src],
        "status": cl["status_1989"].map(COD_STATUS).values.astype(np.uint8)[src],
        "cx": (cp.x.values - ORIGINE[0]).astype(np.float32)[src],
        "cz": (-(cp.y.values - ORIGINE[1])).astype(np.float32)[src],
        "osmTip": cl["osm_tip"].map({"way": 1, "relation": 2}).fillna(0).values.astype(np.uint8)[src],
        "osmId": cl["osm_id"].fillna(0).values.astype(np.uint32)[src],
        "idCladire": cl["id"].values.astype(np.uint32)[src],
    })
    scrie_pachet(app / "cladiri", len(src), tab, legende={"status": {str(i): s for i, s in enumerate(STATUS)}})

    # ---------- linii OSM
    ln = linii_osm(osm_gpkg)

    # străzi
    st = ln[ln["highway"].isin(LATIME_STRADA.keys()) & (ln["tunnel"].isna())].copy()
    st = st[~((st["highway"] == "service") & st["service"].isin(["parking_aisle", "driveway", "drive-through"]))]
    v, n = statistici_wsf_linii(st.geometry, wsf)
    st["wsf_vechi"] = v.round(2); st["wsf_nou"] = n.round(2)
    an_s = st["start_date"].map(an_din)
    stat = np.where((an_s >= 1990).fillna(False), "construit_dupa_1989",
                    np.where((n >= 0.5) & (v < 0.2), "suspect_modern",
                             np.where(v >= 0.3, "probabil", "necunoscut")))
    st["status_1989"] = stat
    topo = harta_toponime(Path(a.toponimie))
    st["nume_azi"] = st["name"]
    st["nume_1989"] = st["name"].map(lambda s: topo.get(normalizeaza(s), s) if isinstance(s, str) else None)
    st["redenumita"] = st["name"].map(lambda s: isinstance(s, str) and normalizeaza(s) in topo)
    st["latime_m"] = st["highway"].map(LATIME_STRADA)
    st[["osm_id", "highway", "nume_azi", "nume_1989", "redenumita", "latime_m", "bridge", "wsf_vechi", "wsf_nou",
        "status_1989", "geometry"]].to_file(out, layer="strazi_1989", driver="GPKG")
    log("străzi:", st["status_1989"].value_counts().to_dict())

    st_ok = st[st["status_1989"].isin(["probabil", "necunoscut"])]
    poli = []; clase = []
    for cls in sorted(set(CLASA_STRADA.values())):
        sub = st_ok[st_ok["highway"].map(CLASA_STRADA) == cls]
        if len(sub) == 0:
            continue
        u = shapely.union_all(sub.geometry.buffer(sub["latime_m"].values / 2, cap_style="round", resolution=3).values)
        u = shapely.simplify(u, 0.3)
        poli.append(u); clase.append(cls)
    tab, src = poligoane_in_pachet(poli)
    tab["clasa"] = np.array(clase, np.uint8)[src]
    scrie_pachet(app / "strazi", len(src), tab)

    # etichete străzi (nume 1989), una pe stradă, pe cel mai lung tronson
    et = []
    for nume, grp in st_ok[st_ok["nume_1989"].notna() & st_ok["highway"].isin(
            ["primary", "secondary", "tertiary", "pedestrian", "residential", "trunk", "unclassified", "living_street"])].groupby("nume_1989"):
        merged = shapely.line_merge(shapely.union_all(grp.geometry.values))
        parts = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
        L = max(parts, key=lambda p: p.length)
        if L.length < 120:
            continue
        p = L.interpolate(0.5, normalized=True)
        p2 = L.interpolate(min(0.5 + 30 / L.length, 1), normalized=True)
        p1 = L.interpolate(max(0.5 - 30 / L.length, 0), normalized=True)
        ang = float(np.degrees(np.arctan2(-(p2.y - p1.y), p2.x - p1.x)))
        clasa = int(max(grp["highway"].map(CLASA_STRADA).fillna(1)))
        nume = nume_afisat(nume)
        if not nume:
            continue
        et.append({"t": nume, "x": round(p.x - ORIGINE[0], 1), "z": round(-(p.y - ORIGINE[1]), 1),
                   "unghi": round(ang, 1), "clasa": clasa, "lung": round(L.length), "redenumita": bool(grp["redenumita"].any()),
                   "azi": grp["nume_azi"].iloc[0]})
    # piețe (poligoane place=square / highway=pedestrian area)
    mp = gpd.read_file(osm_gpkg, layer="multipolygons", on_invalid="ignore")
    mp = mp[mp.geometry.notna()].to_crs(CRS)
    mtg = mp["other_tags"].map(taguri)
    mp["place"] = mtg.map(lambda d: d.get("place")); mp["highway"] = mtg.map(lambda d: d.get("highway"))
    mp["area_highway"] = mtg.map(lambda d: d.get("area:highway"))
    pi = mp[(mp["place"] == "square") | ((mp["highway"] == "pedestrian"))].copy()
    for _, r in pi[pi["name"].notna()].iterrows():
        p = r.geometry.representative_point()
        nume = nume_afisat(topo.get(normalizeaza(r["name"]), r["name"]))
        if not nume:
            continue
        et.append({"t": nume, "x": round(p.x - ORIGINE[0], 1), "z": round(-(p.y - ORIGINE[1]), 1), "unghi": 0,
                   "clasa": 4, "lung": round(r.geometry.area ** 0.5), "redenumita": normalizeaza(r["name"]) in topo,
                   "azi": r["name"]})
    (app / "etichete.json").write_text(json.dumps(et, ensure_ascii=False))
    log("etichete:", len(et))

    # piețe și zone pietonale ca suprafețe
    pp = curata_poligoane(pi.geometry)
    pp = pp[pp.notna()]
    tab, src = poligoane_in_pachet(pp.values)
    scrie_pachet(app / "piete", len(src), tab)

    # căi ferate (+ cele dezafectate: existau probabil în 1989) și tramvai
    cf = ln[ln["railway"].isin(["rail", "abandoned", "disused", "light_rail", "narrow_gauge", "tram"]) & ln["tunnel"].isna()].copy()
    cf["tip"] = np.where(cf["railway"] == "tram", 1, 0).astype(np.uint8)
    cf[["osm_id", "railway", "name", "geometry"]].to_file(out, layer="cale_ferata", driver="GPKG")
    tab = linii_in_pachet(cf.geometry.values); tab["tip"] = cf["tip"].values
    scrie_pachet(app / "cale_ferata", len(cf), tab)

    # ape: poligoane + Bega ca linie cu lățime, dacă nu are poligon
    ap_ = mp[(mp["natural"] == "water") | (mp["landuse"].isin(["reservoir", "basin"])) |
             (mtg.map(lambda d: d.get("waterway")) == "riverbank")].copy()
    ap_["geometry"] = curata_poligoane(ap_.geometry)
    ap_ = ap_[ap_.geometry.notna()]
    ap_[["osm_id", "osm_way_id", "name", "natural", "geometry"]].to_file(out, layer="ape", driver="GPKG")
    ww = ln[ln["waterway"].isin(["river", "canal"])]
    bega_lin = shapely.union_all(ww.geometry.buffer(10).values) if len(ww) else None
    ape_tot = shapely.union_all([*ap_.geometry.values, *([bega_lin] if bega_lin is not None else [])])
    ape_tot = shapely.simplify(ape_tot, 0.5)
    tab, src = poligoane_in_pachet([ape_tot])
    scrie_pachet(app / "ape", len(src), tab)

    # verdeață (parcuri, păduri, cimitire) — doar pentru tonul hărții
    vd = mp[mp["leisure"].isin(["park", "garden"]) | mp["landuse"].isin(["forest", "cemetery", "grass", "meadow"]) |
            mp["natural"].isin(["wood"])].copy()
    vd["geometry"] = curata_poligoane(vd.geometry, 0.5)
    vd = vd[vd.geometry.notna()]
    vd["tip"] = np.select([vd["landuse"] == "cemetery", vd["landuse"].isin(["forest"]) | vd["natural"].isin(["wood"])], [2, 1], 0)
    vd[["osm_id", "osm_way_id", "name", "leisure", "landuse", "natural", "tip", "geometry"]].to_file(out, layer="verdeata", driver="GPKG")
    tab, src = poligoane_in_pachet(vd.geometry.values); tab["tip"] = vd["tip"].values.astype(np.uint8)[src]
    scrie_pachet(app / "verdeata", len(src), tab)

    log("gata:", out, app)


if __name__ == "__main__":
    main()
