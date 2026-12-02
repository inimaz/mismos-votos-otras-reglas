"""Unit tests for pipeline/build_map.py: TopoJSON decoding, projection, Canary Islands inset, SVG paths."""

import math

import pytest
from build_map import decode_arcs, lcc, polygons_of, ring_area, svg_path

# A hand-made topology: a unit square split into two triangles sharing the diagonal arc.
#   arc 0: (0,0) → (1,1)          the shared diagonal
#   arc 1: (1,1) → (1,0) → (0,0)  lower-right triangle's outside
#   arc 2: (1,1) → (0,1) → (0,0)  upper-left triangle's outside
# Quantized and delta-encoded with scale 2, translate (10, 20).
TOPO = {
    "transform": {"scale": [2, 2], "translate": [10, 20]},
    "arcs": [
        [[0, 0], [1, 1]],
        [[1, 1], [0, -1], [-1, 0]],
        [[1, 1], [-1, 0], [0, -1]],
    ],
}


def test_decode_arcs_undoes_delta_encoding_and_transform():
    arcs = decode_arcs(TOPO)
    assert arcs[0] == [(10, 20), (12, 22)]
    assert arcs[1] == [(12, 22), (12, 20), (10, 20)]
    assert arcs[2] == [(12, 22), (10, 22), (10, 20)]


def test_polygon_rings_follow_arcs_and_reverse_negative_ones():
    arcs = decode_arcs(TOPO)
    # Lower-right triangle: diagonal forwards, then arc 1 forwards back to the start.
    geom = {"type": "Polygon", "arcs": [[0, 1]]}
    [poly] = polygons_of(geom, arcs)
    [ring] = poly
    # Consecutive arcs share their joining point, which is kept only once.
    assert ring == [(10, 20), (12, 22), (12, 20), (10, 20)]


def test_multipolygon_gives_one_list_of_rings_per_part():
    arcs = decode_arcs(TOPO)
    # Upper-left triangle uses negative indexes: ~2 = -3 is arc 2 reversed, ~0 = -1 is arc 0 reversed.
    geom = {"type": "MultiPolygon", "arcs": [[[0, 1]], [[-3, -1]]]}
    parts = polygons_of(geom, arcs)
    assert len(parts) == 2
    assert parts[1][0] == [(10, 20), (10, 22), (12, 22), (10, 20)]


def test_ring_area_is_absolute_shoelace():
    assert ring_area([(0, 0), (4, 0), (4, 3), (0, 0)]) == pytest.approx(6)
    assert ring_area([(0, 0), (0, 3), (4, 3), (0, 0)]) == pytest.approx(6)


def test_lcc_keeps_north_up_and_east_right():
    # Madrid (−3.70, 40.42), A Coruña (−8.41, 43.36), Barcelona (2.17, 41.39), Sevilla (−5.98, 37.39)
    mad, cor, bcn, sev = (lcc(*p) for p in [(-3.70, 40.42), (-8.41, 43.36), (2.17, 41.39), (-5.98, 37.39)])
    assert cor[1] > mad[1] > sev[1]  # projected y grows northwards (SVG flips it later)
    assert bcn[0] > mad[0] > cor[0]


def test_lcc_preserves_distances_roughly():
    # Madrid–Barcelona great-circle distance ≈ 505 km (independent figure); projection in km.
    (x1, y1), (x2, y2) = lcc(-3.70, 40.42), lcc(2.17, 41.39)
    assert math.hypot(x2 - x1, y2 - y1) == pytest.approx(505, rel=0.02)


def test_svg_path_closes_each_ring_and_rounds():
    d = svg_path([[[(0, 0), (1.04, 0), (1.04, 2.26), (0, 0)]], [[(5, 5), (6, 5), (6, 6), (5, 5)]]])
    assert d == "M0 0L1 0L1 2.3ZM5 5L6 5L6 6Z"


def test_svg_path_drops_repeated_points_after_rounding():
    d = svg_path([[[(0, 0), (0.01, 0.01), (3, 0), (3, 3), (0, 0)]]])
    assert d == "M0 0L3 0L3 3Z"
