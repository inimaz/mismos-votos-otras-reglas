# /// script
# requires-python = ">=3.8"
# dependencies = ["openpyxl"]
# ///
"""Parse the Ministerio del Interior Congreso XLSX (datos.gob.es) into one JSON per election.

Usage: uv run pipeline/parse_congreso.py [xlsx] [outdir]
"""

import datetime
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
XLSX = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "raw/datosgob/Elecciones-Congreso.xlsx"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data/congreso"

TOTAL_KEYS = {
    "Electores": "electors",
    "Electores CER": "electors_cer",
    "Electores CERA": "electors_cera",
    "Votantes": "voters",
    "Votantes CERA": "voters_cera",
    "Votos válidos": "valid",
    "Votos válidos CERA": "valid_cera",
    "Votos nulos": "null",
    "Votos nulos CERA": "null_cera",
    "Votos en blanco": "blank",
    "Votos en blanco CERA": "blank_cera",
    "Votos a candidaturas": "to_lists",
    "Votos a candidaturas CERA": "to_lists_cera",
    "Escaños": "seats_official",
}
LIST_RE = re.compile(r"^(Votos CERA|Votos|Escaños) \((.*)\)$")


def split_label(label):
    """'PARTIDO POPULAR - PP' -> ('PARTIDO POPULAR', 'PP'). Names may contain ' - ', siglas usually not."""
    if " - " in label:
        name, siglas = label.rsplit(" - ", 1)
        return name.strip(), siglas.strip()
    return label.strip(), label.strip()


def election_id(d, all_dates):
    same_year = sorted(x for x in all_dates if x.year == d.year)
    return f"{d.year}" if len(same_year) == 1 else f"{d.year}-{d.month:02d}"


def main():
    ws = openpyxl.load_workbook(XLSX, read_only=True).worksheets[0]
    rows = ws.iter_rows(values_only=True)
    header = None
    for r in rows:
        if r and r[0] == "Fecha":
            header = r
            break
    prov_cols = []  # (col index, code, name)
    for i, h in enumerate(header):
        m = re.match(r"^(\d+) - (.*)$", str(h or ""))
        if m:
            prov_cols.append((i, int(m.group(1)), m.group(2)))
    total_col = header.index("Total Escaños Nacional")

    elections = defaultdict(
        lambda: {
            "totals": defaultdict(dict),  # prov code -> key -> value
            "lists": {},  # label -> {name, siglas, votes:{}, cera:{}, seats:{}}
            "national_seats": {},
        }
    )
    for r in rows:
        if not isinstance(r[0], datetime.datetime):
            continue
        e = elections[r[0].date()]
        desc = r[3].strip()
        if desc in TOTAL_KEYS:
            for i, code, _ in prov_cols:
                if r[i] is not None:
                    e["totals"][code][TOTAL_KEYS[desc]] = r[i]
            continue
        m = LIST_RE.match(desc)
        if not m:
            raise ValueError(f"Unknown row: {desc!r}")
        kind, label = m.groups()
        name, siglas = split_label(label)
        lst = e["lists"].setdefault(label, {"name": name, "siglas": siglas, "votes": {}, "cera": {}, "seats": {}})
        field = {"Votos": "votes", "Votos CERA": "cera", "Escaños": "seats"}[kind]
        for i, code, _ in prov_cols:
            if r[i]:
                lst[field][code] = r[i]
        if kind == "Escaños" and r[total_col] is not None:
            e["national_seats"][label] = e["national_seats"].get(label, 0) + r[total_col]

    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    all_dates = list(elections)
    for d in sorted(elections):
        e = elections[d]
        eid = election_id(d, all_dates)
        provinces = []
        for _, code, pname in prov_cols:
            t = dict(e["totals"].get(code, {}))
            lists = []
            for label, l in e["lists"].items():
                v, s = l["votes"].get(code, 0), l["seats"].get(code, 0)
                if v or s:
                    lists.append({"id": label, "votes": v, "cera": l["cera"].get(code, 0), "seats": s})
            lists.sort(key=lambda x: -x["votes"])
            provinces.append(
                {
                    "code": code,
                    "name": pname,
                    "seats": sum(x["seats"] for x in lists),
                    **t,
                    "lists": lists,
                }
            )
        parties = {
            label: {
                "name": l["name"],
                "siglas": l["siglas"],
                "national_seats_official": e["national_seats"].get(label, 0),
            }
            for label, l in e["lists"].items()
            if any(l["votes"].values()) or any(l["seats"].values())
        }
        doc = {
            "id": eid,
            "date": d.isoformat(),
            "chamber": "congreso",
            "source": "Ministerio del Interior, datos.gob.es E00003801 (CC BY 4.0)",
            "parties": parties,
            "provinces": provinces,
        }
        (OUT / f"{eid}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1))
        index.append({"id": eid, "date": d.isoformat(), "seats": sum(p["seats"] for p in provinces)})
    (OUT / "index.json").write_text(json.dumps(index, indent=1))
    print(f"Wrote {len(index)} elections to {OUT}")


if __name__ == "__main__":
    main()
