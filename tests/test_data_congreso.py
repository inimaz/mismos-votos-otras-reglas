"""Data tests: every parsed election must agree with all official breakdowns.

Needs the built data: run parse_congreso.py and apply_parties.py first.
"""

import json
from pathlib import Path

import pytest
from checks import (
    deputies_by_province,
    family_seats,
    load_deputies,
    match_deputies,
    national_column_mismatches,
    our_seats_by_province,
    seat_mismatches,
)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/congreso"
KNOWN = json.loads((ROOT / "pipeline/known_anomalies.json").read_text())
FAMILY_REF = json.loads((Path(__file__).parent / "fixtures/family_seats.json").read_text())

if not (DATA / "index.json").exists():
    pytest.skip("data not built: run pipeline/parse_congreso.py + apply_parties.py", allow_module_level=True)

INDEX = json.loads((DATA / "index.json").read_text())
IDS = [e["id"] for e in INDEX]


@pytest.fixture(scope="module")
def docs():
    return {eid: json.loads((DATA / f"{eid}.json").read_text()) for eid in IDS}


@pytest.fixture(scope="module")
def deputies():
    return load_deputies(ROOT / "raw/datosgob/Elecciones-Congreso-cargos-electos.xlsx", INDEX)


def test_all_16_elections_present():
    assert IDS == [
        "1977",
        "1979",
        "1982",
        "1986",
        "1989",
        "1993",
        "1996",
        "2000",
        "2004",
        "2008",
        "2011",
        "2015",
        "2016",
        "2019-04",
        "2019-11",
        "2023",
    ]


@pytest.mark.parametrize("eid", IDS)
def test_350_seats_52_provinces(docs, eid):
    doc = docs[eid]
    assert len(doc["provinces"]) == 52
    assert sum(p["seats"] for p in doc["provinces"]) == 350
    for p in doc["provinces"]:
        assert p["seats"] == p["seats_official"], p["name"]


@pytest.mark.parametrize("eid", IDS)
def test_dhondt_reproduces_official_seats(docs, eid):
    unexpected = [m for m in seat_mismatches(docs[eid]) if m["key"] not in KNOWN]
    assert unexpected == []


@pytest.mark.parametrize("key", sorted(KNOWN))
def test_known_anomalies_still_present(docs, key):
    """If a known anomaly disappears (e.g. data corrected), remove it from known_anomalies.json."""
    eid = key.split("/")[0]
    assert key in {m["key"] for m in seat_mismatches(docs[eid])}


@pytest.mark.parametrize("eid", IDS)
def test_seats_match_official_national_column(docs, eid):
    assert national_column_mismatches(docs[eid]) == []


@pytest.mark.parametrize("eid", IDS)
def test_seats_match_elected_deputies_file(docs, deputies, eid):
    theirs = deputies_by_province(deputies, eid)
    ours = our_seats_by_province(docs[eid])
    assert sum(sum(v.values()) for v in theirs.values()) == 350
    for code in set(ours) | set(theirs):
        uo, ut, _ = match_deputies(ours.get(code, {}), theirs.get(code, {}))
        assert (uo, ut) == ({}, {}), f"province {code}"


@pytest.mark.parametrize("eid", IDS)
def test_every_party_has_a_family(docs, eid):
    assert all(p.get("family") for p in docs[eid]["parties"].values())


@pytest.mark.parametrize("eid", IDS)
def test_family_seats_match_reference(docs, eid):
    got = family_seats(docs[eid])
    for fam, expected in FAMILY_REF[eid].items():
        assert got.get(fam, 0) == expected, fam
