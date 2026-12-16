# Timișoara, 16–25 decembrie 1989

Reconstituire memorială a Revoluției de la Timișoara. Aplicația arată, pe harta orașului din 1989, locurile și orele în care s-au desfășurat evenimentele și în care au căzut victimele. Pentru momentele-cheie are scene 3D, iar modul comemorativ e doar 2D.

**Aplicația:** https://timisoara89.geo-spatial.org  
**Autor:** [Vasile Crăciunescu](https://www.linkedin.com/in/vasilecraciunescu) · [geo-spatial.org](https://geo-spatial.org)  
**Licență:** [MIT](LICENSE)

> Versiune de lucru. Majoritatea materialelor au fost prelucrate automat, așa că pot apărea erori importante de poziționare. Unele surse sînt ele însele contradictorii. Corecturi și completări: contact@geo-spatial.org.

## Rulare locală

Ai nevoie de Node.js 20 sau mai nou.

```bash
cd app
npm ci
npm run dev        # http://127.0.0.1:5189
npm run build      # verificarea tipurilor + pachetul de producție în app/dist
```

Opțional, cu Docker, ca în producție:

```bash
docker build -t timisoara89 .
docker run --rm -p 127.0.0.1:18989:8080 timisoara89   # http://127.0.0.1:18989
```

## Structura

| Calea | Ce conține |
|---|---|
| `app/` | aplicația: TypeScript, Three.js, Vite |
| `app/public/data/` | datele gata de folosit: `istorie.json` (cronologia, victimele, dispozitivele), harta și relieful |
| `scripts/` | scripturile Python (GDAL, GeoPandas) care pregătesc datele |
| `deploy/` | configurația nginx din container și `docker-compose.yml` pentru server |
| `.github/workflows/` | CI/CD: build la fiecare push; la push pe `main`, imaginea Docker urcă în GHCR și e pornită pe server |
| `PLAN-implementare.md` | planul și deciziile proiectului |

## Date și protecția lor

- Datele din `app/public/data/` sînt generate de `scripts/build_app_data.py` din registrele de cercetare.
- Registrele, textele extrase din surse și datele brute (DEM, OSM, Overture, WSF) **nu sînt în depozit**. Registrul victimelor conține date personale ale răniților, iar sursele sînt protejate de drepturile de autor.
- Răniții nu apar cu nume în aplicație: la build, numele lor sînt înlocuite cu inițialele.
- Decedații sînt numiți, ca în orice memorial.
- Lista completă a surselor e în aplicație, la „Surse”.

## Tehnologii

Three.js (WebGL), TypeScript, Vite, earcut și Web Audio API (sunet sintetizat). Datele sînt prelucrate cu Python, GDAL, GeoPandas și Shapely.

Datele geografice vin din:

- Copernicus DEM GLO-30;
- Overture Maps și © contribuitorii OpenStreetMap (ODbL);
- World Settlement Footprint Evolution (DLR).
