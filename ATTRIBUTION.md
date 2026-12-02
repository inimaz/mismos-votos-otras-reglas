# Data attribution / Atribución de los datos

The MIT licence in `LICENSE` covers **the code only**. The election data is covered by its own licence, below.

## Source / Fuente

**Ministerio del Interior. _Resultados Electorales_.** Published on datos.gob.es, dataset E00003801:
https://datos.gob.es/es/catalogo/e00003801-resultados-electorales

- Licence / Licencia: **Creative Commons Attribution 4.0 (CC BY 4.0)**. https://creativecommons.org/licenses/by/4.0/
- Files used / Ficheros utilizados (downloaded 2026-11-29 from `https://descargas.interior.gob.es/datasets/resultados_electorales/`):
  - `Elecciones-Congreso.xlsx` (distribution last updated / última actualización: 2024-01-01)
  - `Elecciones-Congreso-cargos-electos.xlsx`
  - `Elecciones-Senado.xlsx`
  - `Elecciones-Senado-cargos-electos.xlsx`
- Reuse conditions: CC BY 4.0, plus the general conditions of Ley 37/2007 and RD 1495/2011 as described in https://datos.gob.es/es/aviso-legal

The original files are kept unmodified in `raw/datosgob/`.

## Population / Población

**Elaboración propia con datos extraídos del sitio web del INE: www.ine.es**

- _Cifras oficiales de población resultantes de la revisión del Padrón municipal_ (operation 22, one table per province, "<Provincia>: Población por municipios y sexo"), 1996–2025, downloaded 2026-11-30 through `servicios.ine.es/wstempus` by `pipeline/fetch_ine.py`. The raw responses are in `raw/ine/`.
- Reuse conditions: INE legal notice, https://ine.es/dyngs/AYU/es/index.htm?cid=125 (citation as above, mention of the data date, no endorsement).
- `data/population.json` keeps only the province totals. `data/congreso/apportionment.json` (our own work) records which year's figures each election used. INE 1 May 1996 figures stand in for the 1 Jan 1995 ones used in 1996, which aren't in the API; they reproduce the same seats.

## Map / Mapa

**© Instituto Geográfico Nacional (IGN)**, province boundaries (recintos provinciales from the _Líneas límite municipales_), via the pre-built TopoJSON in es-atlas 0.6.0 (https://github.com/martgnz/es-atlas).

- Licence / Licencia: **CC BY 4.0**, https://creativecommons.org/licenses/by/4.0/ (IGN conditions: https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf)
- The original file is kept unmodified in `raw/ign/`. `data/map/provinces.json` is derived and modified by `pipeline/build_map.py`: projected, the Canary Islands moved into an inset, islets under 4 km² dropped, coordinates rounded.

## Changes made / Cambios realizados

The data in `data/` **is derived from the source and modified**:

- converted from XLSX to JSON, one file per election, by `pipeline/parse_congreso.py`;
- every list is tagged with a party "family" (e.g. PSC grouped with PSOE), a left–right position and period names (AP → PP…), via `pipeline/parties.yaml`.

**The family grouping, the left–right positions and the period names are this project's own editorial choices ("elaboración propia"), not official data.** All seat scenarios shown by the app are simulations, not official results.

Known inconsistencies found in the source are documented in `raw/README.md`. The data was not corrected; the official figures are kept as published.

## No endorsement

Neither the Ministerio del Interior, the datos.gob.es portal nor the INE is involved in, sponsors or endorses this project.
