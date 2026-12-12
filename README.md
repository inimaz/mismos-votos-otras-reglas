# ¿Y si…? Mismos votos, otras reglas

![The simulator showing the 2023 Congreso under the current rules](docs/media/screenshot.png)

Re-count every Spanish general election since 1977 with other electoral rules (D'Hondt, Sainte-Laguë, largest
remainder, winner-takes-all, national district, German-style mixed…) and see what Congreso would have come out. Plus a
minigame to share out a province's seats yourself, one at a time.

## It includes a minigame to understand seats repartition

![The minigame: share out a made-up province's seats with D'Hondt](docs/media/minigame.png)

## Run

```sh
pnpm install
pnpm dev         # http://localhost:5173
pnpm test        # engine and UI logic (vitest)
pnpm build       # static site in dist/
```

Pages live in `pages/`, code in `src/`, and the data is served from `data/`.

## Data

`data/` is built from official sources by the Python scripts in `pipeline/` (run with [uv](https://docs.astral.sh/uv/)):

```sh
uv run pipeline/parse_congreso.py && uv run pipeline/apply_parties.py   # election results
uv run pipeline/fetch_ine.py && uv run pipeline/parse_population.py     # population
uv run pipeline/build_map.py                                            # province map
uv run pytest                                                           # data checks
```

## License

Code: [MIT](LICENSE). Data: Ministerio del Interior and IGN (CC BY 4.0) and INE (its own reuse terms); sources and
conditions in [ATTRIBUTION.md](ATTRIBUTION.md).
