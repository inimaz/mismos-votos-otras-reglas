# Raw sources

## `datosgob/` — Ministerio del Interior open data (used)
Catalogue: https://datos.gob.es/es/catalogo/e00003801-resultados-electorales (dataset E00003801, CC BY 4.0)

| File | Contents |
|---|---|
| `Elecciones-Congreso.xlsx` | Congreso 1977–2023 (16 elections), **province level**: electors, voters, valid/blank/null, votes per list, votes from abroad (CERA) separately, seats per list |
| `Elecciones-Congreso-cargos-electos.xlsx` | Every elected deputy with list and province |
| `Elecciones-Senado.xlsx` | Senado 1977–2023, province level (not parsed yet) |
| `Elecciones-Senado-cargos-electos.xlsx` | Every elected senator |

Downloaded 2026-11-29 from `https://descargas.interior.gob.es/datasets/resultados_electorales/<file>.xlsx`.
That server doesn't send its intermediate certificate, so plain `curl` fails TLS. Get the FNMT
intermediate from `http://www.cert.fnmt.es/certs/ACCOMP.crt` (DER → PEM), check that it chains to the
system's trusted FNMT root, then pass it plus the system CAs with `--cacert`. Don't use `-k`.

## `ign/` — province boundaries (used)
`provinces.topojson` is `es/provinces.json` from the npm package `es-atlas` 0.6.0 (code MIT, by Martín
González), copied unmodified on 2026-12-02 (sha256 `46006b08bc75c8c07caeadbd27cf2c7a526f77ec62966dca515498925db26e47`).
es-atlas builds it from the IGN *Líneas límite municipales* (recintos provinciales, ETRS89 + REGCAN95),
simplified (1e-4) and quantized (1e4). Licence of the data: IGN, CC BY 4.0. Ids are INE province codes;
id 54 (territory not attached to any province) is dropped by `pipeline/build_map.py`.

## Municipality / polling-station data (not downloaded yet)
`https://infoelectoral.interior.gob.es/estaticos/docxl/apliextr/<TT><YYYYMM>_MUNI.zip`
(TT = 02 Congreso, 03 Senado; full list in `URLS.txt`). The site is behind a Cloudflare bot check,
so the files have to be downloaded in a browser. They're only needed for the single-member
districts (phase 6b, optional).

## Known anomalies in the official data
Found by the data tests (`tests/test_data_congreso.py`). None of them changes any official seat count.

### Seat allocation that doesn't follow D'Hondt
- **Santa Cruz de Tenerife, 1977.** Official seats: UCD 5, PSOE 2, AP 0. On the published votes
  (UCD 140,237 · PSOE 50,951 · AP 27,828; valid 263,445, so the 3% threshold is 7,903), D'Hondt gives
  the 7th seat to **AP** (27,828) rather than to PSOE's second quotient (25,475.5). The votes match
  Wikipedia's figures exactly, so this isn't a parsing error. Most likely the vote figures were
  corrected after the seats were declared, or the published figures differ from the ones used in the
  official count. We keep the official seats as the "real" baseline. Listed in
  `pipeline/known_anomalies.json`.

### List votes that don't add up to the official "votos a candidaturas" total
| Election | Province | Sum of lists | Official total | Diff |
|---|---|---:|---:|---:|
| 1977 | Araba/Álava | 118,998 | 123,967 | −4,969 (probably a list missing from the file) |
| 1993 | Ávila | 113,337 | 113,319 | +18 |
| 1993 | Cáceres | 258,076 | 258,080 | −4 |
| 1993 | Granada | 462,498 | 462,478 | +20 |
| 1993 | Gipuzkoa | 363,240 | 363,248 | −8 |
| 1993 | Huelva | 247,689 | 246,656 | +1,033 |
| 2000 | Guadalajara | 100,878 | 100,887 | −9 |
| 2000 | Pontevedra | 526,032 | 526,039 | −7 |
| 2008 | Murcia | 760,864 | 760,861 | +3 |

The scenario engine uses the list votes as published, and the official *valid* votes as the base for
the threshold.

### Labelling quirks to keep in mind
- The same party can appear under several acronyms in one election (e.g. 2008 `PP` and `P.P.`,
  2015 `C's` and `C´s`). The family mapping (`pipeline/parties.yaml`) groups them.
- Federated parties run as separate lists (2023: PSOE, PSC, PSdeG, PSE, PSIB, PSN). National totals
  only make sense after applying the family mapping.

## Differences between family totals and official party totals
Grouping by family is a judgement call (documented with `NOTE` in `pipeline/parties.yaml`), so a few
national totals differ from the usual published ones:
- 2000: PCE/IU 9 = IU 8 + IC-V 1.
- 2019-04 / 2019-11: PP 68 / 91 includes Navarra Suma's 2 seats.
- 1982: PP 107 includes the AP-PDP-PDL-UCD coalition in the Basque Country.
- 2015 and 2016: PSOE includes the PSOE–Nueva Canarias coalition lists.
