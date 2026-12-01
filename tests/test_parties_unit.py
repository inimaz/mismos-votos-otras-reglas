"""Party family classification: one case per rule and per bug found while building parties.yaml."""

import pytest
from apply_parties import classify

CASES = [
    # (year, name, siglas, expected family)
    (2023, "PARTIDO SOCIALISTA OBRERO ESPAÑOL", "PSOE", "psoe"),
    (2023, "PARTIT DELS SOCIALISTES DE CATALUNYA (PSC-PSOE)", "PSC", "psoe"),
    (1989, "PARTIDO SOCIALISTA DE EUSKADI", "PSOE.", "psoe"),
    (2015, "PARTIDO SOCIALISTA OBRERO ESPAÑOL-NUEVA CANARIAS", "PSOE-NCa", "psoe"),
    (1979, "PART. SOCIALISTA OBRERO ESPAÑOL(SECTOR HISTORICO)", "PSOE-H", None),  # split, not PSOE
    (1977, "FEDERACION DE PARTIDOS DE ALIANZA POPULAR", "AP", "pp"),
    (1979, "COALICION DEMOCRATICA", "CD", "pp"),
    (1986, "COALICION POPULAR", "AP-PDP-PL", "pp"),
    (2008, "PARTIDO POPULAR", "P.P.", "pp"),
    (2019, "NAVARRA SUMA", "NA+", "pp"),
    (2015, "PARTIDO POPULAR-FORO", "PP-FORO", "pp"),
    (1989, "UNION DEL PUEBLO NAVARRO CON PARTIDO POPULAR", "UPN-PP", "pp"),
    (1979, "PARTIDO UNION NACIONAL", "UN", "un"),
    (1977, "PARTIDO POPULAR CANARIO", "PPCAN", None),  # unrelated to PP
    (2011, "FORO DE CIUDADANOS", "FAC", "fac"),  # its own family; not Cs, not PP when alone
    (2023, "UNION DEL PUEBLO NAVARRO", "U.P.N.", "upn"),  # UPN alone (with PP it is pp)
    (1979, "CENTRISTES DE CATALUNYA", "CC-UCD", "ucd"),
    (2015, "PODEMOS", "PODEMOS", "podemos"),
    (2015, "COMPROMÍS-PODEMOS-ÉS EL MOMENT", "PODEMOS-COM", "podemos"),
    (2015, "UNIDAD POPULAR: UNIDAD POPULAR EN COMÚN, IZQUIERDA", "UPeC-IU", "pce_iu"),  # bug found: 'EN COMUN'
    (2016, "UNIDOS PODEMOS", "PODEMOS-IU-EQUO", "up"),
    (2016, "COMPROMÍS-PODEMOS-EUPV: A LA VALENCIANA", "PODEMOS-COM", "up"),
    (2023, "COMPROMÍS - SUMAR: SUMEM PER GUANYAR", "COMPROMÍS", "sumar"),
    (2019, "MÉS COMPROMÍS", "MÉS COMPROMÍS", "compromis"),
    (2019, "MÁS PAÍS-EQUO", "MÁS PAÍS-EQUO", "mas_pais"),
    (1977, "PARTIDO COMUNISTA DE ESPAÑA", "PCE", "pce_iu"),
    (1982, "P.COMUNISTA DE EUSKADI-EUSKADIKO PARTIDO KOMUNIS", "PCE-EPK", "pce_iu"),
    (1986, "PARTIDO COMUNISTA EUSKADI-EUSKADIKO PARTIDU KOMUNI", "PCE-EPK", "pce_iu"),
    (2011, "IU - LOS VERDES: LA IZQUIERDA PLURAL / EZKER ANITZ", "IU-LV", "pce_iu"),
    (2023, "PARTIDO COMUNISTA DE LOS TRABAJADORES DE ESPAÑA", "PCTE", None),  # not PCE
    (1977, "COALICION ELECT.PACTE DEMOCRATIC PER CATALUNYA", "PDPC", "ciu"),
    (2015, "DEMOCRÀCIA I LLIBERTAT. CONVERGÈNCIA. DEMÒCRATES.", "DL", "ciu"),
    (2023, "JUNTS PER CATALUNYA - JUNTS", "JUNTS", "ciu"),
    (2023, "PARTIT DEMÒCRATA EUROPEU CATALÀ-ESPAI CIU", "PDeCAT-E-CiU", None),  # ran against Junts
    (1977, "COALICION ELECTORAL ESQUERRA DE CATALUÑA", "EC-FED", "erc"),
    (2011, "EUZKO ALDERDI JELTZALEA-PARTIDO NACIONALISTA VASCO", "E.A.J.-P.N.", "pnv"),
    (2011, "AMAIUR", "AMAIUR", "bildu"),
    (2016, "BNG-NÓS CANDIDATURA GALEGA", "BNG-NÓS", "bng"),
    (2019, "NUEVA CANARIAS-COALICIÓN CANARIA", "NC-CCa-PNC", "cc"),
    (2015, "CIUDADANOS PARTIDO DE LA CIUDADANÍA", "C´s", "cs"),
    (1982, "PARTIDO SOCIALISTA DE ANDALUCIA - PARTIDO ANDALUZ", "PSA-PA", "pa"),
    (1993, "PARTIDO ANDALUZ DE PROGRESO", "PAP", None),
]


@pytest.mark.parametrize("year,name,siglas,expected", CASES, ids=[f"{c[0]}-{c[2]}" for c in CASES])
def test_classify(year, name, siglas, expected):
    assert classify(name, siglas, year) == expected


def test_every_family_has_a_left_right_position():
    """The hemicycle seats families left→right by `lr` (0 = far left, 10 = far right)."""
    from pathlib import Path

    import yaml

    fams = yaml.safe_load((Path(__file__).parent.parent / "pipeline/parties.yaml").read_text())["families"]
    missing = [k for k, v in fams.items() if not isinstance(v.get("lr"), (int, float)) or not 0 <= v["lr"] <= 10]
    assert missing == []


def test_families_json_carries_lr(tmp_path=None):
    import json
    from pathlib import Path

    fams = json.loads((Path(__file__).parent.parent / "data/congreso/families.json").read_text())
    assert all("lr" in v for v in fams.values())


def test_era_names_reach_families_json():
    """Public labels follow the party's name at the time (AP in 1977, PP from 1989)."""
    import json
    from pathlib import Path

    fams = json.loads((Path(__file__).parent.parent / "data/congreso/families.json").read_text())
    assert fams["pp"]["name"] == "PP"
    assert fams["pp"]["era"]["1977"] == "AP" and fams["pp"]["era"]["1989"] == "PP"
    assert fams["ciu"]["era"]["2023"] == "Junts"


def test_every_party_that_won_a_seat_has_an_explicit_left_right_position():
    """Coalitions use the left–right axis: no seat-winning party may sit at the default 'other' position."""
    import json
    from pathlib import Path

    data = Path(__file__).parent.parent / "data/congreso"
    fams = json.loads((data / "families.json").read_text())
    unplaced = set()
    for e in json.loads((data / "index.json").read_text()):
        doc = json.loads((data / f"{e['id']}.json").read_text())
        for p in doc["provinces"]:
            for l in p["lists"]:
                f = doc["parties"][l["id"]]["family"]
                if l["seats"] and fams[f].get("other"):
                    unplaced.add(f"{e['id']} {f}")
    assert sorted(unplaced) == []
