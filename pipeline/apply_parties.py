# /// script
# requires-python = ">=3.8"
# dependencies = ["pyyaml"]
# ///
"""Apply parties.yaml: add a 'family' to every party in data/congreso/*.json and write families.json.

Prints the lists left unmapped that hold at least 0.5% in some province, plus seats per family.
Usage: uv run pipeline/apply_parties.py
"""

import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/congreso"
CFG = yaml.safe_load((Path(__file__).parent / "parties.yaml").read_text())


def norm(s, strip_spaces=False):
    s = unicodedata.normalize("NFKD", s.upper())
    s = "".join(c for c in s if not unicodedata.combining(c)).replace(".", "").replace("´", "'")
    s = re.sub(r"\s+", "" if strip_spaces else " ", s).strip()
    return s


RULES = []
for r in CFG["rules"]:
    RULES.append(
        {
            "name": re.compile(r["name"]) if "name" in r else None,
            "siglas": re.compile(r["siglas"]) if "siglas" in r else None,
            "years": r.get("years"),
            "family": r["family"],
        }
    )


def classify(name, siglas, year):
    n, s = norm(name), norm(siglas, strip_spaces=True)
    for r in RULES:
        if r["years"] and not (r["years"][0] <= year <= r["years"][1]):
            continue
        if (r["name"] and r["name"].search(n)) or (r["siglas"] and r["siglas"].search(s)):
            return r["family"]
    return None


def main():
    families = {k: dict(v) for k, v in CFG["families"].items()}
    index = json.loads((DATA / "index.json").read_text())
    unmapped = []
    for e in index:
        path = DATA / f"{e['id']}.json"
        doc = json.loads(path.read_text())
        year = int(e["date"][:4])
        for p in doc["parties"].values():
            fam = classify(p["name"], p["siglas"], year)
            if fam is None:
                fam = "other:" + norm(p["siglas"], strip_spaces=True)
                families.setdefault(fam, {"name": p["siglas"], "color": "#9E9E9E", "lr": 5, "other": True})
            elif fam not in families:
                raise ValueError(f"Rule points to unknown family {fam!r}")
            p["family"] = fam
        seats, votes = Counter(), Counter()
        for prov in doc["provinces"]:
            base = prov.get("valid") or sum(l["votes"] for l in prov["lists"])
            for l in prov["lists"]:
                fam = doc["parties"][l["id"]]["family"]
                seats[fam] += l["seats"]
                votes[fam] += l["votes"]
                if fam.startswith("other:") and (l["votes"] >= 0.005 * base or l["seats"]):
                    unmapped.append(
                        (
                            e["id"],
                            prov["name"],
                            doc["parties"][l["id"]]["siglas"],
                            doc["parties"][l["id"]]["name"],
                            l["votes"],
                            l["seats"],
                        )
                    )
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
        top = ", ".join(f"{families[f]['name']} {n}" for f, n in seats.most_common() if n)
        print(f"{e['id']}: {top}")
    (DATA / "families.json").write_text(json.dumps(families, ensure_ascii=False, indent=1))

    seen = {}
    for eid, prov, sig, name, v, s in unmapped:
        k = (eid, sig, name)
        a = seen.setdefault(k, [0, 0, set()])
        a[0] += v
        a[1] += s
        a[2].add(prov)
    print(f"\nUnmapped lists with >=0.5% in a province or a seat ({len(seen)}):")
    for (eid, sig, name), (v, s, provs) in sorted(seen.items(), key=lambda x: -x[1][0]):
        print(f"  {eid} {sig:14.14} {v:>8} votes {s} seats  {name[:55]}  [{len(provs)} prov]")


if __name__ == "__main__":
    main()
