# Data attribution / Atribución de los datos

The MIT licence in `LICENSE` covers **the code only**. The election data is covered by its own licence, below.

## Source / Fuente
**Ministerio del Interior. *Resultados Electorales*.** Published on datos.gob.es, dataset E00003801:
https://datos.gob.es/es/catalogo/e00003801-resultados-electorales

- Licence / Licencia: **Creative Commons Attribution 4.0 (CC BY 4.0)**. https://creativecommons.org/licenses/by/4.0/
- Files used / Ficheros utilizados (downloaded 2026-11-29 from `https://descargas.interior.gob.es/datasets/resultados_electorales/`):
  - `Elecciones-Congreso.xlsx` (distribution last updated / última actualización: 2024-01-01)
  - `Elecciones-Congreso-cargos-electos.xlsx`
  - `Elecciones-Senado.xlsx`
  - `Elecciones-Senado-cargos-electos.xlsx`
- Reuse conditions: CC BY 4.0, plus the general conditions of Ley 37/2007 and RD 1495/2011 as described in https://datos.gob.es/es/aviso-legal

The original files are kept unmodified in `raw/datosgob/`.

## Changes made / Cambios realizados
The data in `data/` **is derived from the source and modified**:
- converted from XLSX to JSON, one file per election, by `pipeline/parse_congreso.py`;
- every list is tagged with a party "family" (e.g. PSC grouped with PSOE), a left–right position and period names (AP → PP…), via `pipeline/parties.yaml`.

**The family grouping, the left–right positions and the period names are this project's own editorial choices ("elaboración propia"), not official data.** All seat scenarios shown by the app are simulations, not official results.

Known inconsistencies found in the source are documented in `raw/README.md`. The data was not corrected; the official figures are kept as published.

## No endorsement
Neither the Ministerio del Interior nor the datos.gob.es portal is involved in, sponsors or endorses this project.
