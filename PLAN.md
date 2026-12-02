# Elecciones — Scenario Player

Re-run Spanish general elections under alternative seat-allocation rules and compare against reality.

## Working agreement: TDD

Every change follows red → green → refactor:

1. **Red**: write the test first (unit test for a function, data test for a dataset property, regression test for each bug found) and run it to see it fail for the expected reason.
2. **Green**: write the minimum code that makes it pass.
3. **Refactor**: clean up with the suite green.

- Each bug gets a regression test before the fix (e.g. the 2015 "Unidad Popular en Común" misclassification).
- Expected values come from an independent source (textbook examples, official results, hand-computed cases), never from the code's own output.
- Occasionally break the code on purpose to check that a test catches it.
- Suites that must stay green: `uv run pytest` (Python pipeline + data) and `npm test` (TS engine + UI logic, from phase 3).

## Decisions

- **Form**: web app (Vite + TypeScript), data prepared by Python scripts into static JSON.
- **Chambers**: Congreso first. Senado raw data is stored now; Senado scenarios come in a later phase.
- **Data**: all general elections 1977–2023 (16: 1977, 79, 82, 86, 89, 93, 96, 2000, 04, 08, 11, 15, 16, 2019-A, 2019-N, 2023, plus any later ones published), at **municipality** level.
- **Source**: Ministerio del Interior, infoelectoral.interior.gob.es (official zip files in fixed-width format).
- **Party grouping**: curated `parties.yaml` maps each official list to a national "family" (PSC→PSOE, UPN+PP, confluences→UP/Sumar…). The UI can switch between "as they ran" and "grouped".
- **Districts**: drawn on a map, each with roughly equal electors, using IGN/INE municipality boundaries.

## Scenarios

1. **Current system**: D'Hondt per province, 3% province threshold (blank votes count toward the base), real seats per province for that year.
2. **National proportional**: one national district, with a selectable method and threshold.
3. **Winner-takes-all per province**: the most-voted list gets all of the province's seats.
4. **Parameter tweaks**: method (D'Hondt / Sainte-Laguë / Hare largest remainder), threshold (0/3/5%, province or national), minimum seats per province, house size.
5. **Mixed (German-style)**: province seats plus national top-up seats until the result is proportional (with an overhang-seat option).
6. **Single-member districts**: N districts per province (N = that year's seats), first-past-the-post. Optional, 2008–2023 only (see phase 6b).

## Results view

Hemicycle · difference vs real result · majority check (176) and minimal winning coalitions · Gallagher index + votes per seat · province map (district map only with scenario 6).

## Phases

### 1. Data ingestion (Python, `pipeline/`) — Congreso province level DONE 2026-11-29

- Source actually used: datos.gob.es XLSX (`raw/datosgob/`, from descargas.interior.gob.es; that server is missing the FNMT intermediate cert, so curl needs `--cacert` with ACCOMP.crt added). infoelectoral zip files are behind Cloudflare → download manually in a browser when municipality data is needed (phase 6b).
- `uv run pipeline/parse_congreso.py` → `data/congreso/*.json`. 16/16 elections reproduce the official seats (checked by `tests/test_data_congreso.py`). 1 known anomaly (Santa Cruz de Tenerife 1977, see `pipeline/known_anomalies.json`) and a few small vote-sum inconsistencies in the source (see `raw/README.md`).
- TODO: Senado XLSX parse (downloaded already); 2026-11-29 election when the Ministry publishes it.

Original plan:

- Download the Congreso + Senado zip files for every election into `raw/` (gitignored).
- Parse the fixed-width files: candidaturas (03), municipal totals (05), municipal votes per list (06), totals at province level and above (07/08), Senate candidate votes.
- Output `data/congreso/<year>.json`: provinces → seats, electors, valid, blank, null, votes per list; municipalities → INE code, electors, votes per list. CERA (vote from abroad) is kept as a separate pseudo-municipality per province.
- **Validation gate**: rerunning D'Hondt with a 3% threshold on the parsed data must reproduce the official seats in every province, for every election. All 16 must pass.
- Save Senate data as-is (candidate votes per province) for phase 7.

### 2. Party mapping — DONE 2026-11-29

- `pipeline/parties.yaml` (families + ordered regex rules, judgement calls marked NOTE), applied by `uv run pipeline/apply_parties.py`. It adds `family` to each party in `data/congreso/*.json` and writes `data/congreso/families.json`. Family seat totals match the official national results for all 16 elections.
- Build: `uv run pipeline/parse_congreso.py && uv run pipeline/apply_parties.py` (parse overwrites the JSON, so always re-apply).
- Test (TDD, pytest): `uv run pytest`. 147 tests: D'Hondt/threshold units, one classify case per mapping rule or bug, and per-election data tests (52 provinces/350 seats, D'Hondt reproduces official seats except known anomalies, official national seat column, elected-deputies file, every list has a family, family seats vs `tests/fixtures/family_seats.json`).
- Not covered yet: votes per family (zero-seat lists can be misgrouped without failing a seat test).
- Sources + anomalies documented in `raw/README.md`.

Original plan:

- `parties.yaml`: list code/name per election → family + color.
- A script lists unmapped lists that hold ≥0.5% of votes anywhere, so nothing relevant is missed.

### 3. Allocation engine (TS, `src/engine/`): TDD with vitest — DONE 2026-11-29

- `methods.ts` (`allocate`, `applyThreshold`, `winnerTakesAll`) and `scenario.ts` (`runScenario`, `officialSeats`, `gallagher`, `CURRENT_SYSTEM`). `npm test`: 47 tests, including all 16 real elections reproduced province by province. Mutation-checked (threshold `>=`→`>`, D'Hondt divisors).
- Grouping by family pools a family's lists within each district _before_ the threshold (as if they ran as one list).

Tests are written before the code, in this order:

1. `highestAverages` with D'Hondt and Sainte-Laguë divisors: textbook examples, zero seats, single list, more seats than votes.
2. Tie-breaking: the list with more total votes wins; if still tied, the earlier list id wins (deterministic; LOREG would draw lots).
3. `largestRemainder` (Hare, Droop): textbook examples, including one where Hare and D'Hondt differ.
4. `applyThreshold`: % of valid votes (blank included), at exactly the threshold, province vs national base.
5. `winnerTakesAll`: plurality takes every seat; ties.
6. `runScenario(election, scenario)`: per-province allocation, a single national district, winner-takes-all, grouped by family vs as they ran.
7. **Regression against real data**: the "current system" scenario reproduces the official seats in all 16 elections (except the known anomaly), matching the Python checks.
8. `gallagher` index: hand-computed example, 0 when seats match votes exactly.

- Mixed (German-style) allocation goes with phase 5.

### 4. UI MVP — DONE 2026-11-29

- `npm run dev` → http://localhost:5173. Vanilla TS + Vite, `data/` served as static files. Spanish UI, public/playful design (context in `.impeccable.md`).
- Tested logic (`src/app/`, written test-first): majority, minimal winning coalitions, seat rows + biggest swings (headline), hemicycle geometry (count, half-ring, left→right, no overlap), seat order by left–right position, era labels (AP 1977 → PP 1989…), shareable URL state. 81 vitest + 150 pytest.
- UI: election chips, 4 presets (actual / "un voto, un voto" / proporcional 5 % / ganador se lo lleva todo) + manual controls, animated hemicycle with legend and tooltip, seat table (the table view), coalitions, Gallagher, share button. Checked by screenshots at 1366 px and 360/390 px: no console errors, no horizontal scroll.
- Families now have `lr` (left–right 0–10) and `era` names in `parties.yaml`.
- Known gaps: party colours are fixed by real-world identity and were not run through a colour-blindness check; similar colours (CUP/CC yellow, many grey "others") rely on labels. Coalitions are pure arithmetic (no ideological filter).

### 5. Mixed system + parameter tweaks — DONE 2026-11-30

- Population: INE official Padrón figures per province 1996–2025 (`pipeline/fetch_ine.py` → `raw/ine/`, `pipeline/parse_population.py` → `data/population.json`). Reference year per election in `data/congreso/apportionment.json` (year before the election was called).
- `src/engine/apportion.ts`: LOREG art. 162 with adjustable total/minimum. **Reproduces the official seats per province for all 10 elections 1996–2023** (test). 1977–1993: no open de jure population that reproduces the seats (INE census de facto series tried: 2–19 provinces off), so house size/minimum are disabled for those years.
- Scenario: `seats {provincial, national, minimum}`. Province seats are official when equal to 350 with minimum 2, otherwise re-apportioned by population (minimum shrinks if it doesn't fit). National seats are compensatory (levelling, Sainte-Laguë; overhang parties and sub-threshold district winners keep their seats; total fixed). Compensatory only, no parallel seats (decided 2026-11-30).
- UI (decided 2026-11-30): one "Diputados en total" slider (300–400, Constitution) plus a split bar "¿De dónde salen?" (provincias | nacionales). Left end = today, right end = all national (pure proportional). Presets are positions on it: actual 350/0, mixto 300/50, un voto un voto 0/350 (Sainte-Laguë, 0 %), proporcional 5 % 0/350. National seats drawn as hollow rings in the hemicycle (only when mixed). Before 1996 (no population): provinces locked at 350, national seats added on top (≤ 400). Logic in `src/app/chamber.ts` (tested). URL params p/c/min.
- Bugs caught by tests: Ceuta/Melilla reserved seats when absent; sub-threshold district winners not removed from the levelling pool (gave 428 instead of 400). Each has a regression test, plus a 16-election invariant (350 + 50 = 400).

Original plan:

- Redistribute seats by population for other house sizes or minimum seats (LOREG rule: 2 per province + 1 each for Ceuta and Melilla + the rest by largest remainder on population).

### Coalitions (2026-12-01)

- "¿Quién podría gobernar?" uses minimal-range coalitions (Leiserson / de Swaan): minimal winning (every member necessary, no size cap), sorted by left–right span, then fewer parties, then fewer seats; top 6 shown. `minimalRangeCoalitions` in `src/app/analysis.ts` (tested). Replaced Axelrod's connected coalitions the same day: they forced tiny parties in between into coalitions that didn't need them (e.g. UPN in Junts+PP+VOX). Every party that ever won a seat now has an explicit `lr` (pytest), including new families UPN, Foro, UN, PSP, UDC, CG, UPC, CAIC, CIC, Teruel Existe. Sanity check: 2023 shows the real investiture bloc (179).

### 6. Province map — DONE 2026-12-02

- Source: IGN province boundaries (CC BY 4.0) as pre-built by es-atlas 0.6.0, kept unmodified in `raw/ign/provinces.topojson`.
- `uv run pipeline/build_map.py` → `data/map/provinces.json` (81 KB): one pre-projected SVG path per province (Lambert conformal conic 37°/43°), so the web app needs no map library. Canarias are moved into an inset frame below the mainland at the same scale; Ceuta and Melilla get a circle marker (they'd be a few pixels otherwise). Islets under 4 km² are dropped.
- Tests: `tests/test_map_unit.py` (TopoJSON decoding, projection vs the real Madrid–Barcelona distance, SVG paths) and `tests/test_data_map.py` (52 provinces = every election's codes, paths inside the viewBox, north up / east right, only Canarias inside the inset, markers, size < 120 KB). Mutation-checked (dropping the y flip fails the geography test).
- `src/app/map.ts` (`provinceViews`, `changeShare`, vitest): per-province seats vs real, winner (seat tie → more votes; full tie → none), seats that change party (the larger of gained and lost, so re-apportioned provinces count too), `deltas` per party (gains then losses, biggest first) and `gainer` (most seats gained; ties → more votes; none if only losses).
- UI section "Provincia a provincia" with two modes: "Quién gana" (winner's colour, legend = provinces won) and "Cambios vs. real" (colour of the party that gains most seats there, opacity = share of the province's real seats that change party; grey = only loses seats, e.g. to national seats). Opacity rather than an oklch colour mix, which shifted PP blue to teal and PSOE red to orange. Hover/tap shows seats plus the change in the table's notation ("vs. real: PP ▲ +21 · PSOE ▼ −10") and the previous winner; the tooltip is kept inside the map. National-district scenarios show a note instead (no province seats); mixed scenarios say the national seats aren't on the map. Mode isn't in the URL.
- Checked by screenshots at 1366 px and 390 px: no console errors, no horizontal scroll. Under the current system the 1977 map shows 1 changed seat: the known Santa Cruz de Tenerife anomaly.

### 6b. Single-member districts (scenario 6) — optional, recent elections only

Why it is separate: first-past-the-post needs to know where votes are inside each province, so it needs municipality votes, boundaries and a districting algorithm. That makes it the most expensive part of the plan, and its results depend heavily on where the lines are drawn (another algorithm or seed can swing seats). The UI must say "with these districts", not "under FPTP". Scenario 3 (winner takes all per province) already shows the majoritarian distortion, so if this turns out too costly, drop it.

- Scope: 2008–2023 only (fewer municipality changes, data easier to get). Older elections show the scenario as unavailable.
- Municipality votes: infoelectoral zip files (behind Cloudflare → download by hand in a browser), parsed into `data/congreso/municipios/<year>.json`.
- Municipality boundaries (current) + a crosswalk by INE code for merges/splits since 2008.
- District drawing, run offline in Python and saved per election: municipality adjacency graph, then split each province into N contiguous parts with similar electors (region-growing plus balancing first, `gerrychain` later if needed).
- Big cities (Madrid, Barcelona, etc.) need several districts: use polling-section data or split them in proportion to electors.
- CERA votes: share them across the province's districts in proportion to electors, or ignore them (UI toggle).

### 7. Senado

- Turn candidate votes into party votes (top candidate per list, or the average of its candidates), then apply the same scenarios to the 208 elected seats. Appointed senators stay fixed.

## Open questions

- Phase 6b: should districts be redrawn for each election (seats per province change), or fixed?
- Phase 6b: polling sections (secciones) for the big cities are much bigger data; decide when starting 6b.
