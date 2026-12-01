"""Population per province (INE, official Padrón figures), used to apportion seats between provinces."""

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
POP = ROOT / "data/population.json"

if not POP.exists():
    pytest.fail("data/population.json missing: run pipeline/fetch_ine.py + pipeline/parse_population.py", pytrace=False)

DOC = json.loads(POP.read_text())


def test_has_source_and_licence():
    assert "INE" in DOC["source"]
    assert DOC["licence"]


def test_every_padron_year_from_1996_has_all_52_provinces():
    years = sorted(int(y) for y in DOC["years"])
    assert years[0] == 1996 and years[-1] >= 2022
    for y, provs in DOC["years"].items():
        assert sorted(int(c) for c in provs) == list(range(1, 53)), y


def test_known_values():
    # Soria, 1 Jan 2022: 88,377 (RD 1037/2022; reported by El Mirón de Soria). 2021: 88,747 (370 more).
    assert DOC["years"]["2022"]["42"] == 88_377
    assert DOC["years"]["2021"]["42"] == 88_747
    assert 47_000_000 < sum(DOC["years"]["2022"].values()) < 48_500_000  # Spain ≈ 47.5 M


def test_province_names_are_kept_for_traceability():
    assert DOC["names"]["15"] in ("Coruña, A", "A Coruña")
