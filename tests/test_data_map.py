"""data/map/provinces.json: pre-projected province shapes for the results map."""

import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "data/map/provinces.json"

if not MAP.exists():
    pytest.fail("data/map/provinces.json missing: run uv run pipeline/build_map.py", pytrace=False)

DOC = json.loads(MAP.read_text())
BY_CODE = {p["code"]: p for p in DOC["provinces"]}
VIEW = [float(v) for v in DOC["viewBox"].split()]
ELECTIONS = sorted((ROOT / "data/congreso").glob("[12]*.json"))
NUM = re.compile(r"-?\d+(?:\.\d+)?")


def points(d):
    nums = [float(n) for n in NUM.findall(d)]
    return list(zip(nums[::2], nums[1::2]))


def bbox(d):
    pts = points(d)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def centre(code):
    x0, y0, x1, y1 = bbox(BY_CODE[code]["d"])
    return (x0 + x1) / 2, (y0 + y1) / 2


def inside(box, outer):
    return outer[0] <= box[0] and outer[1] <= box[1] and box[2] <= outer[2] and box[3] <= outer[3]


def test_source_and_licence():
    assert "IGN" in DOC["source"]
    assert "CC BY 4.0" in DOC["licence"]


def test_exactly_the_52_electoral_provinces():
    assert sorted(BY_CODE) == list(range(1, 53))


@pytest.mark.parametrize("path", ELECTIONS, ids=lambda p: p.stem)
def test_every_election_province_has_a_shape(path):
    election = json.loads(path.read_text())
    assert {p["code"] for p in election["provinces"]} <= set(BY_CODE)


def test_names_for_traceability():
    assert BY_CODE[28]["name"] == "Madrid"
    assert BY_CODE[7]["name"] == "Illes Balears"


def test_every_shape_is_a_closed_svg_path_inside_the_viewbox():
    x0, y0, w, h = VIEW
    for p in DOC["provinces"]:
        assert re.fullmatch(r"(M[^MZ]+Z)+", p["d"]), p["code"]
        bx = bbox(p["d"])
        assert x0 <= bx[0] and y0 <= bx[1] and bx[2] <= x0 + w and bx[3] <= y0 + h, p["code"]


def test_geography_is_the_right_way_round():
    # SVG y grows downwards: north has smaller y.
    assert centre(15)[1] < centre(28)[1] < centre(41)[1]  # A Coruña, Madrid, Sevilla
    assert centre(15)[0] < centre(28)[0] < centre(8)[0]  # A Coruña, Madrid, Barcelona
    assert centre(7)[0] > centre(8)[0] - 50  # Baleares east of the coast


def test_canary_islands_sit_in_the_inset_frame_and_nothing_else_does():
    frame = DOC["inset"]
    fbox = (frame["x"], frame["y"], frame["x"] + frame["w"], frame["y"] + frame["h"])
    for code, p in BY_CODE.items():
        b = bbox(p["d"])
        if code in (35, 38):
            assert inside(b, fbox), code
        else:
            overlaps = b[0] < fbox[2] and fbox[0] < b[2] and b[1] < fbox[3] and fbox[1] < b[3]
            assert not overlaps, code
    # Las Palmas (Gran Canaria, Fuerteventura, Lanzarote) is east of Santa Cruz de Tenerife.
    assert centre(35)[0] > centre(38)[0]


def test_ceuta_and_melilla_get_a_visible_marker():
    for code in (51, 52):
        m = BY_CODE[code]["marker"]
        x0, y0, x1, y1 = bbox(BY_CODE[code]["d"])
        assert x0 - 1 <= m["cx"] <= x1 + 1 and y0 - 1 <= m["cy"] <= y1 + 1
        assert m["r"] >= 6
    assert all("marker" not in p for c, p in BY_CODE.items() if c not in (51, 52))
    assert centre(52)[0] > centre(51)[0]  # Melilla east of Ceuta


def test_small_enough_for_phones():
    assert MAP.stat().st_size < 120_000
