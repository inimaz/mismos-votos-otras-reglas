"""Unit tests for pipeline/checks.py (pure functions, no data files needed)."""

from checks import dhondt, eligible_lists, match_deputies, national_column_mismatches, seat_mismatches


def test_dhondt_textbook_example():
    # Quotients: A 100,50,33.3,25 · B 80,40,26.7 · C 30 · D 20 → top 8 = A4 B3 C1
    seats, tie = dhondt({"A": 100000, "B": 80000, "C": 30000, "D": 20000}, 8)
    assert seats == {"A": 4, "B": 3, "C": 1}
    assert tie is False


def test_dhondt_detects_tie_for_last_seat():
    seats, tie = dhondt({"A": 200, "B": 100}, 2)  # A/2 == B/1
    assert sum(seats.values()) == 2
    assert tie is True


def test_dhondt_single_list_takes_all():
    assert dhondt({"A": 10}, 5) == ({"A": 5}, False)


def test_threshold_is_3_percent_of_valid_votes_including_blank():
    # valid = 1000 (lists 990 + blank 10). 3% = 30: B (30) qualifies, C (29) does not.
    lists = [{"id": "A", "votes": 931}, {"id": "B", "votes": 30}, {"id": "C", "votes": 29}]
    assert eligible_lists(lists, valid=1000) == {"A": 931, "B": 30}


def _prov(code, seats, lists, valid=None):
    return {
        "code": code,
        "name": f"P{code}",
        "seats": seats,
        "valid": valid or sum(l["votes"] for l in lists),
        "lists": lists,
    }


def test_seat_mismatches_empty_when_dhondt_reproduces_official():
    doc = {
        "id": "X",
        "provinces": [_prov(1, 3, [{"id": "A", "votes": 600, "seats": 2}, {"id": "B", "votes": 400, "seats": 1}])],
    }
    assert seat_mismatches(doc) == []


def test_seat_mismatches_reports_province_and_diff():
    doc = {
        "id": "X",
        "provinces": [_prov(1, 3, [{"id": "A", "votes": 600, "seats": 1}, {"id": "B", "votes": 400, "seats": 2}])],
    }
    [m] = seat_mismatches(doc)
    assert m["key"] == "X/1"
    assert m["diff"] == {"A": (2, 1), "B": (1, 2)}  # (computed, official)


def test_national_column_mismatches():
    doc = {
        "parties": {
            "A": {"siglas": "A", "national_seats_official": 3},
            "B": {"siglas": "B", "national_seats_official": 1},
        },
        "provinces": [
            _prov(1, 2, [{"id": "A", "votes": 9, "seats": 2}, {"id": "B", "votes": 1, "seats": 0}]),
            _prov(2, 1, [{"id": "A", "votes": 9, "seats": 1}]),
        ],
    }
    assert national_column_mismatches(doc) == [("B", 1, 0)]


def test_match_deputies_by_name_then_siglas_then_seat_count():
    ours = {("JUNTS PER CATALUNYA - JUNTS - JXCAT", "JUNTS"): 2, ("PARTIDO POPULAR", "PP"): 3, ("VOX", "VOX"): 1}
    theirs = {("JUNTS PER CATALUNYA - JUNTS", "JXCAT - JUNTS"): 2, ("PARTIDO POPULAR", "P.P."): 3, ("VOX", "VOX"): 1}
    unmatched_ours, unmatched_theirs, by_count = match_deputies(ours, theirs)
    assert unmatched_ours == {} and unmatched_theirs == {}
    assert by_count == 1  # only Junts needed the seat-count fallback


def test_match_deputies_reports_real_differences():
    unmatched_ours, unmatched_theirs, _ = match_deputies({("A", "A"): 2}, {("A", "A"): 1, ("B", "B"): 1})
    assert unmatched_ours == {("A", "A"): 2}
    assert unmatched_theirs == {("A", "A"): 1, ("B", "B"): 1}
