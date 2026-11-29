"""Validation helpers used by the test suite (tests/). Pure functions plus one xlsx loader."""
from collections import Counter, defaultdict
from fractions import Fraction


def dhondt(votes, seats):
    """votes: {id: n}. Returns ({id: seats won}, tie) where tie means the last seat was a tie."""
    quots = sorted(((Fraction(v, d), v, k) for k, v in votes.items() for d in range(1, seats + 1)),
                   reverse=True)
    won = Counter(k for _, _, k in quots[:seats])
    tie = seats < len(quots) and quots[seats - 1][0] == quots[seats][0]
    return dict(won), tie


def eligible_lists(lists, valid, threshold_pct=3):
    """Lists with at least threshold_pct% of valid votes (valid includes blank votes, per LOREG)."""
    return {l["id"]: l["votes"] for l in lists if l["votes"] * 100 >= threshold_pct * valid}


def seat_mismatches(doc):
    """Provinces where D'Hondt + 3% on the published votes doesn't give the official seats."""
    out = []
    for p in doc["provinces"]:
        valid = p.get("valid") or sum(l["votes"] for l in p["lists"])
        got, tie = dhondt(eligible_lists(p["lists"], valid), p["seats"])
        real = {l["id"]: l["seats"] for l in p["lists"] if l["seats"]}
        if got != real:
            diff = {k: (got.get(k, 0), real.get(k, 0)) for k in set(got) | set(real)
                    if got.get(k, 0) != real.get(k, 0)}
            out.append({"key": f"{doc['id']}/{p['code']}", "province": p["name"], "diff": diff, "tie": tie})
    return out


def national_column_mismatches(doc):
    """[(list id, official national seats, sum of provincial seats)] where they differ."""
    prov_sum = Counter()
    for p in doc["provinces"]:
        for l in p["lists"]:
            prov_sum[l["id"]] += l["seats"]
    return [(k, v["national_seats_official"], prov_sum[k]) for k, v in doc["parties"].items()
            if v["national_seats_official"] != prov_sum[k]]


def _norm(s):
    return " ".join(str(s).upper().split())


def match_deputies(ours, theirs):
    """Match {(name, siglas): seats} from our data against the elected-deputies file, for one province.

    Matches by list name, then by siglas, then pairs the leftovers by seat count (the two files split
    'NAME - SIGLAS' labels differently). Returns (unmatched ours, unmatched theirs, matched-by-count).
    """
    o = {(_norm(n), _norm(s)): v for (n, s), v in ours.items()}
    t = {(_norm(n), _norm(s)): v for (n, s), v in theirs.items()}
    orig_o = dict(zip(((_norm(n), _norm(s)) for n, s in ours), ours))
    orig_t = dict(zip(((_norm(n), _norm(s)) for n, s in theirs), theirs))
    for field in (0, 1):
        for ko in list(o):
            for kt in list(t):
                if ko[field] == kt[field] and o[ko] == t[kt]:
                    del o[ko], t[kt]
                    break
    by_count = 0
    if o and sorted(o.values()) == sorted(t.values()):
        by_count = len(o)
        o, t = {}, {}
    return ({orig_o[k]: v for k, v in o.items()}, {orig_t[k]: v for k, v in t.items()}, by_count)


def load_deputies(path, index):
    """Elected-deputies xlsx → Counter{(election id, province code, list name, siglas): n}."""
    import openpyxl
    by_date = {e["date"]: e["id"] for e in index}
    out = Counter()
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    for r in ws.iter_rows(values_only=True):
        if hasattr(r[0], "date"):
            out[(by_date[r[0].date().isoformat()], r[3], r[6], r[7])] += 1
    return out


def deputies_by_province(deputies, eid):
    out = defaultdict(dict)
    for (e, code, name, siglas), n in deputies.items():
        if e == eid:
            out[code][(name, siglas)] = n
    return dict(out)


def our_seats_by_province(doc):
    out = defaultdict(dict)
    for p in doc["provinces"]:
        for l in p["lists"]:
            if l["seats"]:
                party = doc["parties"][l["id"]]
                out[p["code"]][(party["name"], party["siglas"])] = l["seats"]
    return dict(out)


def family_seats(doc):
    c = Counter()
    for p in doc["provinces"]:
        for l in p["lists"]:
            c[doc["parties"][l["id"]]["family"]] += l["seats"]
    return dict(c)
