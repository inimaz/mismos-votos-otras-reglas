# /// script
# requires-python = ">=3.8"
# ///
"""raw/ine/*.json → data/population.json: {years: {year: {province code: population}}}.

Province codes are INE codes, the same codes the Ministerio del Interior uses.
Usage: uv run pipeline/parse_population.py
"""

import json
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw/ine"
OUT = ROOT / "data/population.json"


def norm(name):
    """'Coruña, A' and 'A Coruña' → 'A CORUNA'. Keeps 'Balears, Illes' consistent on both sides."""
    if ", " in name and "/" not in name:
        a, b = name.split(", ", 1)
        name = f"{b} {a}"
    s = unicodedata.normalize("NFKD", name.upper())
    return "".join(c for c in s if not unicodedata.combining(c)).strip()


def main():
    election = json.loads((ROOT / "data/congreso/2023.json").read_text())
    code_by_name = {norm(p["name"]): p["code"] for p in election["provinces"]}
    tables = json.loads((RAW / "tablas_operacion_22.json").read_text())
    years, names = {}, {}
    for t in tables:
        path = RAW / f"{t['Id']}.json"
        if not path.exists():
            continue
        prov = t["Nombre"].split(":")[0].strip()
        code = code_by_name.get(norm(prov))
        if code is None:
            raise ValueError(f"Province not matched: {prov!r}")
        series = [
            s
            for s in json.loads(path.read_text())
            if s["Nombre"].strip() == f"{prov}. Total. Total habitantes. Personas."
        ]
        # The province total and a same-named capital (e.g. Soria) share the label: the total is the larger.
        total = max(series, key=lambda s: max(d["Valor"] for d in s["Data"]))
        names[str(code)] = prov
        for d in total["Data"]:
            years.setdefault(str(d["Anyo"]), {})[str(code)] = int(d["Valor"])
    doc = {
        "source": "INE, Cifras oficiales de población resultantes de la revisión del Padrón municipal "
        "(operación 22, tablas «<Provincia>: Población por municipios y sexo»), servicios.ine.es/wstempus",
        "licence": "INE aviso legal (https://ine.es/dyngs/AYU/es/index.htm?cid=125): reuse allowed, commercial or not, citing "
        "«Elaboración propia con datos extraídos del sitio web del INE: www.ine.es»; no endorsement by INE.",
        "reference_date": "1 January of each year (1996: 1 May)",
        "names": dict(sorted(names.items(), key=lambda kv: int(kv[0]))),
        "years": {y: dict(sorted(v.items(), key=lambda kv: int(kv[0]))) for y, v in sorted(years.items())},
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    print(f"{len(names)} provinces, years {min(years)}–{max(years)} → {OUT}")


if __name__ == "__main__":
    main()
