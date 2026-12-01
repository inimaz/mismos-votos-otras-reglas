# /// script
# requires-python = ">=3.8"
# ///
"""Download INE official population figures (Padrón, operation 22) per province into raw/ine/.

One table per province ("<Provincia>: Población por municipios y sexo"); its largest
"Total" series is the province total. Raw JSON is saved unmodified.
Usage: uv run pipeline/fetch_ine.py
"""

import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "raw/ine"
API = "https://servicios.ine.es/wstempus/js/ES"


def get(path):
    with urllib.request.urlopen(f"{API}/{path}", timeout=60) as r:
        return r.read()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tables_raw = get("TABLAS_OPERACION/22")
    (OUT / "tablas_operacion_22.json").write_bytes(tables_raw)
    tables = [
        t
        for t in json.loads(tables_raw)
        if t["Nombre"].endswith("Población por municipios y sexo.")
        or t["Nombre"].endswith("Población por municipios y sexo. ")
    ]
    print(f"{len(tables)} province tables")
    for t in tables:
        body = get(f"DATOS_TABLA/{t['Id']}?nult=60")
        (OUT / f"{t['Id']}.json").write_bytes(body)
        print(f"  {t['Id']} {t['Nombre'].split(':')[0]} ({len(body) // 1024} KB)")


if __name__ == "__main__":
    main()
