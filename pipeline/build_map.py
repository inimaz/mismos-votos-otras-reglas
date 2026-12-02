# /// script
# requires-python = ">=3.8"
# ///
"""raw/ign/provinces.topojson → data/map/provinces.json: one pre-projected SVG path per province.

Projecting here keeps the web app free of map libraries: the browser only draws <path d="…">.
- Mainland, Baleares, Ceuta and Melilla: Lambert conformal conic (standard parallels 37° and 43°).
- Canary Islands: same projection and scale, centred on the islands, moved into an inset frame below
  the mainland (the usual Spanish convention), so they are not rotated or shrunk.
- Ceuta and Melilla are a few pixels wide, so they also get a circle marker to hover and colour.

Usage: uv run pipeline/build_map.py
"""

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "raw/ign/provinces.topojson"
OUT = ROOT / "data/map/provinces.json"

R = 6371.0  # km
KM_PER_UNIT = 1.25  # SVG units: ~1000 wide for the mainland
CANARIAS = (35, 38)
TINY = (51, 52)  # Ceuta, Melilla
MARKER_R = 7
MIN_ISLET_KM2 = 4  # smaller islets are dropped (invisible at this scale)
MARGIN = 12
INSET_GAP = 24


def decode_arcs(topo):
    """Quantized, delta-encoded arcs → absolute (lon, lat) points."""
    (sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
    out = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        out.append(pts)
    return out


def _ring(indexes, arcs):
    ring = []
    for i in indexes:
        pts = arcs[i] if i >= 0 else arcs[~i][::-1]
        ring.extend(pts if not ring else pts[1:])
    return ring


def polygons_of(geom, arcs):
    """A Polygon or MultiPolygon → list of polygons, each a list of rings (outer first)."""
    polys = [geom["arcs"]] if geom["type"] == "Polygon" else geom["arcs"]
    return [[_ring(r, arcs) for r in poly] for poly in polys]


def ring_area(ring):
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:]))) / 2


def _lcc_constants(phi1=37.0, phi2=43.0):
    p1, p2 = math.radians(phi1), math.radians(phi2)
    t = lambda p: math.tan(math.pi / 4 + p / 2)
    n = math.log(math.cos(p1) / math.cos(p2)) / math.log(t(p2) / t(p1))
    f = math.cos(p1) * t(p1) ** n / n
    return n, f, t


_N, _F, _T = _lcc_constants()


def lcc(lon, lat, lon0=-3.0, lat0=40.0):
    """Lambert conformal conic, km, y growing northwards."""
    rho = lambda p: R * _F / _T(math.radians(p)) ** _N
    theta = _N * math.radians(lon - lon0)
    return rho(lat) * math.sin(theta), rho(lat0) - rho(lat) * math.cos(theta)


def _fmt(v):
    v = round(v, 1)
    return str(int(v)) if v == int(v) else str(v)


def svg_path(polygons):
    """Polygons of (x, y) rings → 'M…L…Z' per ring, coordinates to one decimal, repeats dropped."""
    parts = []
    for poly in polygons:
        for ring in poly:
            pts = []
            for x, y in ring[:-1] if ring[0] == ring[-1] else ring:
                p = (_fmt(x), _fmt(y))
                if not pts or pts[-1] != p:
                    pts.append(p)
            if len(pts) >= 3:
                parts.append("M" + "L".join(f"{x} {y}" for x, y in pts) + "Z")
    return "".join(parts)


def _round_units(polygons, step):
    """Snap to a grid of `step` units and drop repeated points: cheap simplification for a small map."""
    out = []
    for poly in polygons:
        rings = []
        for ring in poly:
            pts = []
            for x, y in ring:
                p = (round(x / step) * step, round(y / step) * step)
                if not pts or pts[-1] != p:
                    pts.append(p)
            if len(pts) >= 4:
                rings.append(pts)
        if rings:
            out.append(rings)
    return out


def main():
    topo = json.loads(SRC.read_text())
    arcs = decode_arcs(topo)
    geoms = [g for g in topo["objects"]["provinces"]["geometries"] if 1 <= int(g["id"]) <= 52]

    # Project to km. Canarias get their own centre so they stay upright.
    shapes = {}
    for g in geoms:
        code = int(g["id"])
        centre = {"lon0": -15.7, "lat0": 28.5} if code in CANARIAS else {}
        polys = []
        for poly in polygons_of(g, arcs):
            km = [[lcc(lon, lat, **centre) for lon, lat in ring] for ring in poly]
            if code in TINY or ring_area(km[0]) >= MIN_ISLET_KM2:
                polys.append(km)
        if not polys:  # keep at least the largest part
            allp = [[[lcc(lon, lat) for lon, lat in r] for r in p] for p in polygons_of(g, arcs)]
            polys = [max(allp, key=lambda p: ring_area(p[0]))]
        # km → SVG units, y flipped (north up)
        shapes[code] = (
            g["properties"]["name"],
            [[[(x / KM_PER_UNIT, -y / KM_PER_UNIT) for x, y in r] for r in p] for p in polys],
        )

    def box(codes):
        pts = [pt for c in codes for p in shapes[c][1] for r in p for pt in r]
        return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)

    main_codes = [c for c in shapes if c not in CANARIAS]
    mx0, my0, mx1, my1 = box(main_codes)
    cx0, cy0, cx1, cy1 = box(CANARIAS)
    # Inset: Canarias' box padded, its top-left just below the mainland's lower-left corner.
    pad = 8
    frame = {"x": mx0, "y": my1 + INSET_GAP, "w": cx1 - cx0 + 2 * pad, "h": cy1 - cy0 + 2 * pad}
    dx, dy = frame["x"] + pad - cx0, frame["y"] + pad - cy0
    for c in CANARIAS:
        name, polys = shapes[c]
        shapes[c] = (name, [[[(x + dx, y + dy) for x, y in r] for r in p] for p in polys])

    # Move everything so the viewBox starts at (0, 0).
    ox, oy = mx0 - MARGIN, my0 - MARGIN
    width = max(mx1, frame["x"] + frame["w"]) - ox + MARGIN
    height = frame["y"] + frame["h"] - oy + MARGIN
    frame = {
        "x": round(frame["x"] - ox, 1),
        "y": round(frame["y"] - oy, 1),
        "w": round(frame["w"], 1),
        "h": round(frame["h"], 1),
    }

    provinces = []
    for code in sorted(shapes):
        name, polys = shapes[code]
        polys = [[[(x - ox, y - oy) for x, y in r] for r in p] for p in polys]
        entry = {"code": code, "name": name, "d": svg_path(_round_units(polys, 1 if code not in TINY else 0.1))}
        if code in TINY:
            pts = [pt for p in polys for r in p for pt in r]
            entry["marker"] = {
                "cx": round(sum(p[0] for p in pts) / len(pts), 1),
                "cy": round(sum(p[1] for p in pts) / len(pts), 1),
                "r": MARKER_R,
            }
        provinces.append(entry)

    doc = {
        "source": "IGN (Instituto Geográfico Nacional), Líneas límite / recintos provinciales, via es-atlas 0.6.0",
        "licence": "CC BY 4.0 · © Instituto Geográfico Nacional",
        "projection": "Lambert conformal conic 37°/43°; Canarias moved into an inset at the same scale",
        "viewBox": f"0 0 {_fmt(width)} {_fmt(height)}",
        "inset": frame,
        "provinces": provinces,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(
        f"{OUT.relative_to(ROOT)}: {len(provinces)} provinces, {OUT.stat().st_size // 1024} KB, viewBox {doc['viewBox']}"
    )


if __name__ == "__main__":
    main()
