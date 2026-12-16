#!/usr/bin/env python3
"""Pregătește relieful Timișoarei pentru aplicație, din Copernicus DEM GLO-30.

Sursa: COG-ul pentru România de la geo-spatial.org (S211 în registrul de surse).
Copernicus GLO-30 este un DSM: conține clădirile și vegetația de la momentul
achiziției (TanDEM-X, 2011–2015). Pentru 1989 avem nevoie doar de teren, așa că
scriptul derivă o suprafață de teren aproximativă (filtru de percentilă jos +
netezire), iar diferența DSM − teren e salvată separat, ca strat de control.

Pași:
  1. subset din COG (direct prin HTTP range, fără a descărca tot fișierul)
  2. reproiectare în Stereo 70 (EPSG:3844), 25 m, pe o fereastră fără margini goale
  3. „teren aproximativ” = percentilă joasă pe ~425 m, plafonată la +3 m peste
     minimul pe ~2 km (scoate pădurile mari), apoi netezire gaussiană
  4. export pentru Three.js: heightmap PNG 16 biți + JSON cu metadate în
     coordonatele locale ale aplicației (origine Piața Operei, X = est, Z = sud)
  5. previzualizări (hillshade) pentru verificare vizuală

Necesită: GDAL (binarele) + numpy, scipy, Pillow — toate în mediul conda geo-arm.
Rulare (din rădăcina proiectului):
  /opt/anaconda3/envs/geo-arm/bin/python -I scripts/dem/pregateste_dem.py
  (sau, cu mediul activat: conda activate geo-arm && python -I scripts/dem/pregateste_dem.py)
Implicit, binarele GDAL și baza PROJ se iau din mediul Python care rulează scriptul;
--gdal-bin / --proj-data le suprascriu (de ex. GDAL-ul din QGIS).
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

COG_URL = "https://services.geo-spatial.org/data/dem/copdem30_ro.tif"
# Fereastra în WGS84 pentru extragere (puțin mai mare decît cea finală)
WGS84_WIN = (21.13, 45.82, 21.33, 45.69)  # ulx uly lrx lry
# Fereastra finală în Stereo 70, aleasă integral în interiorul subsetului WGS84
S70_EXTENT = (199600, 473000, 214300, 486500)  # xmin ymin xmax ymax
RES = 25.0
# Originea coordonatelor locale ale aplicației: Piața Operei (21.2257 E, 45.7538 N)
ORIGIN_S70 = (206586.0, 479616.0)

TEREN_PERCENTILA = 3
TEREN_FEREASTRA_PX = 17  # 17 × 25 m ≈ 425 m: mai mare decît cele mai multe blocuri și hale
# Plafon pe fereastră mare, pentru obiecte mai mari de 425 m (Pădurea Verde ≈ 1,5 km,
# platformele industriale): terenul nu urcă mai mult de PLAFON_M peste minimul local larg.
# Relieful natural al orașului variază cu doar cîțiva metri pe 1,5 km.
PLAFON_FEREASTRA_PX = 81  # ≈ 2 km
PLAFON_PERCENTILA = 2
PLAFON_M = 3.0
TEREN_SIGMA_PX = 2.5


def run(cmd, env):
    r = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"Eșec: {' '.join(cmd)}\n{r.stderr}")
    return r.stdout


def read_envi(path_bil, w, h):
    return np.fromfile(path_bil, dtype="<f4").reshape(h, w)


def write_geotiff(arr, ref_hdr_dir, out_tif, gdal, env, name):
    """Scrie arr (float32) ca GeoTIFF, preluînd georeferențierea din ENVI-ul de referință."""
    tmp_bil = ref_hdr_dir / f"{name}.bil"
    arr.astype("<f4").tofile(tmp_bil)
    src_hdr = (ref_hdr_dir / "dsm.hdr").read_text()
    (ref_hdr_dir / f"{name}.hdr").write_text(src_hdr)
    run([f"{gdal}/gdal_translate", "-q", "-of", "GTiff", "-a_srs", "EPSG:3844",
         "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", "-co", "TILED=YES",
         str(tmp_bil), str(out_tif)], env)


def hillshade(z, res, az=315.0, alt=35.0, exag=1.0):
    gy, gx = np.gradient(z * exag, res)
    slope = np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    azr, altr = np.radians(360 - az + 90), np.radians(alt)
    hs = np.sin(altr) * np.cos(slope) + np.cos(altr) * np.sin(slope) * np.cos(azr - aspect)
    return np.clip(hs, 0, 1)


def main():
    ap = argparse.ArgumentParser()
    prefix = Path(sys.prefix)
    ap.add_argument("--gdal-bin", default=str(prefix / "bin"))
    ap.add_argument("--proj-data",
                    default=str(prefix / "share" / "proj") if (prefix / "share" / "proj" / "proj.db").exists() else None)
    ap.add_argument("--out", default="date/dem")
    ap.add_argument("--app-out", default="app/public/data/teren")
    ap.add_argument("--tmp", default=None, help="director de lucru (implicit: <out>/_lucru)")
    a = ap.parse_args()

    env = dict(os.environ)
    if a.proj_data:
        env["PROJ_DATA"] = a.proj_data
    gdal = a.gdal_bin
    if not Path(gdal, "gdalwarp").exists():
        sys.exit(f"Nu găsesc gdalwarp în {gdal}; rulează cu Python-ul din geo-arm sau dă --gdal-bin.")
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    app_out = Path(a.app_out); app_out.mkdir(parents=True, exist_ok=True)
    tmp = Path(a.tmp) if a.tmp else out / "_lucru"; tmp.mkdir(parents=True, exist_ok=True)

    # 1. subset WGS84 din COG
    wgs = out / "copdem30_timisoara_wgs84.tif"
    if not wgs.exists():
        run([f"{gdal}/gdal_translate", "-q", "-projwin", *map(str, WGS84_WIN),
             "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", "-co", "TILED=YES",
             f"/vsicurl/{COG_URL}", str(wgs)], {**env, "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"})

    # 2. reproiectare Stereo 70, 25 m
    dsm_tif = out / "copdem30_timisoara_3844_25m_dsm.tif"
    run([f"{gdal}/gdalwarp", "-q", "-overwrite", "-s_srs", "EPSG:4326", "-t_srs", "EPSG:3844",
         "-tr", str(RES), str(RES), "-te", *map(str, S70_EXTENT), "-r", "cubic",
         "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", "-co", "TILED=YES",
         str(wgs), str(dsm_tif)], env)
    run([f"{gdal}/gdal_translate", "-q", "-of", "ENVI", str(dsm_tif), str(tmp / "dsm.bil")], env)
    w = int((S70_EXTENT[2] - S70_EXTENT[0]) / RES)
    h = int((S70_EXTENT[3] - S70_EXTENT[1]) / RES)
    dsm = read_envi(tmp / "dsm.bil", w, h).astype(np.float64)
    if not np.all(np.isfinite(dsm)) or dsm.min() < 50:
        sys.exit(f"DSM cu valori lipsă sau suspecte (min={dsm.min():.1f}); verifică fereastra.")

    # 3. teren aproximativ
    low = ndimage.percentile_filter(dsm, TEREN_PERCENTILA, size=TEREN_FEREASTRA_PX, mode="nearest")
    baza = ndimage.percentile_filter(dsm, PLAFON_PERCENTILA, size=PLAFON_FEREASTRA_PX, mode="nearest")
    baza = ndimage.gaussian_filter(baza, PLAFON_FEREASTRA_PX / 4, mode="nearest")
    low = np.minimum(low, baza + PLAFON_M)
    teren = ndimage.gaussian_filter(low, TEREN_SIGMA_PX, mode="nearest")
    # terenul nu poate fi deasupra suprafeței măsurate (DSM ușor netezit, ca să nu preia zgomotul)
    teren = np.minimum(teren, ndimage.gaussian_filter(dsm, 1.5, mode="nearest") + 0.5)
    teren = ndimage.gaussian_filter(teren, 1.0, mode="nearest")
    ndsm = dsm - teren
    teren_tif = out / "copdem30_timisoara_3844_25m_teren.tif"
    ndsm_tif = out / "copdem30_timisoara_3844_25m_ndsm_control.tif"
    write_geotiff(teren, tmp, teren_tif, gdal, env, "teren")
    write_geotiff(ndsm, tmp, ndsm_tif, gdal, env, "ndsm")

    # 4. export pentru Three.js
    zmin, zmax = float(np.floor(teren.min())), float(np.ceil(teren.max()))
    q = np.round((teren - zmin) / (zmax - zmin) * 65535).astype(np.uint16)
    Image.fromarray(q).save(app_out / "teren_25m.png")  # PNG 16 biți, gri
    q.astype("<u2").tofile(app_out / "teren_25m.u16")  # același conținut, brut (browserele reduc PNG-ul la 8 biți)
    x0, y0, x1, y1 = S70_EXTENT
    meta = {
        "descriere": "Teren aproximativ Timișoara (DSM Copernicus GLO-30 filtrat), pentru Three.js",
        "sursa": "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 și © Airbus Defence and Space GmbH 2014-2018, "
                 "furnizat în cadrul programului Copernicus al UE; subset din COG-ul geo-spatial.org",
        "crs_sursa": "EPSG:3844",
        "rezolutie_m": RES,
        "latime_px": w, "inaltime_px": h,
        "extent_stereo70": {"xmin": x0, "ymin": y0, "xmax": x1, "ymax": y1},
        "origine_locala_stereo70": {"E": ORIGIN_S70[0], "N": ORIGIN_S70[1], "loc": "Piața Operei"},
        "extent_local": {  # X = est, Z = sud (Z = -(N - N0)); valori pe marginile celulelor
            "xmin": x0 - ORIGIN_S70[0], "xmax": x1 - ORIGIN_S70[0],
            "zmin": -(y1 - ORIGIN_S70[1]), "zmax": -(y0 - ORIGIN_S70[1]),
        },
        "fisier_brut": "teren_25m.u16 (uint16 little-endian, rînd cu rînd)",
        "codare": "uint16; altitudine_m = alt_min + v/65535 * (alt_max - alt_min); rîndul 0 = nord",
        "alt_min_m": zmin, "alt_max_m": zmax,
        "alt_origine_m": float(teren[int((y1 - ORIGIN_S70[1]) / RES), int((ORIGIN_S70[0] - x0) / RES)]),
        "parametri_teren": {"percentila": TEREN_PERCENTILA, "fereastra_px": TEREN_FEREASTRA_PX,
                            "plafon_fereastra_px": PLAFON_FEREASTRA_PX, "plafon_m": PLAFON_M,
                            "sigma_px": TEREN_SIGMA_PX},
    }
    (app_out / "teren_25m.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))

    # 5. previzualizări
    def save_hs(z, name, exag):
        hs = hillshade(z, RES, exag=exag)
        Image.fromarray((hs * 255).astype(np.uint8)).save(out / name)
    save_hs(dsm, "previzualizare_dsm_hillshade.png", 3)
    save_hs(teren, "previzualizare_teren_hillshade_x10.png", 10)
    nd = np.clip(ndsm / 30.0, 0, 1)
    Image.fromarray((255 - nd * 255).astype(np.uint8)).save(out / "previzualizare_ndsm_control.png")

    print(json.dumps({
        "dsm": [round(float(dsm.min()), 1), round(float(dsm.max()), 1)],
        "teren": [round(float(teren.min()), 1), round(float(teren.max()), 1)],
        "ndsm_p50_p95_p99_max": [round(float(np.percentile(ndsm, p)), 1) for p in (50, 95, 99)]
                                + [round(float(ndsm.max()), 1)],
        "alt_origine": round(meta["alt_origine_m"], 1),
        "dim": [w, h],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
