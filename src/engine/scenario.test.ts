import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  differingProvinces,
  gallagher,
  nationalVotes,
  officialResult,
  officialSeats,
  runScenario,
  CURRENT_SYSTEM,
  type Election,
} from "./scenario";

/**
 * Tiny hand-made election: two provinces, three lists. PSC and PSOE are separate lists of the same family.
 *   P1 (3 seats, valid 100): PSOE 50, PP 40, X 10
 *   P2 (2 seats, valid 100): PSC 45, PP 35, X 20
 */
const TINY: Election = {
  id: "tiny",
  date: "2000-01-01",
  parties: {
    PSOE: { name: "PSOE", siglas: "PSOE", family: "psoe" },
    PSC: { name: "PSC", siglas: "PSC", family: "psoe" },
    PP: { name: "PP", siglas: "PP", family: "pp" },
    X: { name: "X", siglas: "X", family: "other:X" },
  },
  provinces: [
    {
      code: 1,
      name: "P1",
      seats: 3,
      valid: 100,
      lists: [
        { id: "PSOE", votes: 50, seats: 2 },
        { id: "PP", votes: 40, seats: 1 },
        { id: "X", votes: 10, seats: 0 },
      ],
    },
    {
      code: 2,
      name: "P2",
      seats: 2,
      valid: 100,
      lists: [
        { id: "PSC", votes: 45, seats: 1 },
        { id: "PP", votes: 35, seats: 1 },
        { id: "X", votes: 20, seats: 0 },
      ],
    },
  ],
};

describe("runScenario", () => {
  it("current system: D'Hondt per province with a 3% threshold", () => {
    // P1: 50,40,25 → PSOE 2 PP 1 · P2: 45,35 → PSC 1 PP 1
    const r = runScenario(TINY, CURRENT_SYSTEM);
    expect(r.districts.map((d) => d.seats)).toEqual([
      { PSOE: 2, PP: 1 },
      { PSC: 1, PP: 1 },
    ]);
    expect(r.national).toEqual({ PSOE: 2, PP: 2, PSC: 1 });
    expect(r.totalSeats).toBe(5);
  });

  it("grouping by family merges PSC into PSOE", () => {
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family" });
    expect(r.national).toEqual({ psoe: 3, pp: 2 });
  });

  it("two lists of one family in the same province still compete separately (as in the real count)", () => {
    // 3 seats, quotients 49, 28, 24.5, 23 → B, A1, B. Pooling A1+A2 (51) would give the family 2 seats instead.
    const split: Election = {
      id: "split",
      date: "2000-01-01",
      parties: {
        A1: { name: "A1", siglas: "A1", family: "a" },
        A2: { name: "A2", siglas: "A2", family: "a" },
        B: { name: "B", siglas: "B", family: "b" },
      },
      provinces: [
        {
          code: 1,
          name: "P",
          seats: 3,
          valid: 100,
          lists: [
            { id: "A1", votes: 28, seats: 1 },
            { id: "A2", votes: 23, seats: 0 },
            { id: "B", votes: 49, seats: 2 },
          ],
        },
      ],
    };
    const r = runScenario(split, { ...CURRENT_SYSTEM, grouping: "family" });
    expect(r.national).toEqual(officialSeats(split, "family"));
    expect(r.national).toEqual({ a: 1, b: 2 });
    expect(r.districts[0]!.seats).toEqual({ a: 1, b: 2 });
  });

  it("national district: one D'Hondt over summed votes and all seats", () => {
    // family totals: psoe 95, pp 75, X 30 over 5 seats → 95, 75, 47.5, 37.5, 31.7 → psoe 3, pp 2
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, districts: "national", grouping: "family" });
    expect(r.districts).toHaveLength(1);
    expect(r.national).toEqual({ psoe: 3, pp: 2 });
  });

  it("national district with Hare gives the small list a seat", () => {
    // quota 40: psoe 2.375, pp 1.875, X 0.75 → floors 2,1,0; remainders pp .875, X .75 → pp, X
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, method: "hare", districts: "national", grouping: "family" });
    expect(r.national).toEqual({ psoe: 2, pp: 2, "other:X": 1 });
  });

  it("winner-takes-all per province", () => {
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, method: "winner-takes-all", grouping: "family" });
    expect(r.national).toEqual({ psoe: 5 });
  });

  it("district threshold uses the province's valid votes", () => {
    // 15%: P1 drops X (10%), P2 keeps X (20%). P2 D'Hondt 45,35,22.5,20 → PSC 1, PP 1
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, threshold: { pct: 15, scope: "district" } });
    expect(r.districts[1]!.seats).toEqual({ PSC: 1, PP: 1 });
  });

  it("national threshold uses national valid votes (X has 30/200 = 15%)", () => {
    const hare = {
      ...CURRENT_SYSTEM,
      method: "hare" as const,
      districts: "national" as const,
      grouping: "family" as const,
    };
    expect(runScenario(TINY, { ...hare, threshold: { pct: 15, scope: "national" } }).national["other:X"]).toBe(1);
    expect(
      runScenario(TINY, { ...hare, threshold: { pct: 16, scope: "national" } }).national["other:X"],
    ).toBeUndefined();
  });

  it("officialSeats returns the real result in the same shape", () => {
    expect(officialSeats(TINY, "as-ran")).toEqual({ PSOE: 2, PP: 2, PSC: 1 });
    expect(officialSeats(TINY, "family")).toEqual({ psoe: 3, pp: 2 });
  });

  it("officialResult gives the real seats per province, and the current system reproduces it", () => {
    const real = officialResult(TINY, "family");
    expect(real.districts.map((d) => d.seats)).toEqual([
      { psoe: 2, pp: 1 },
      { psoe: 1, pp: 1 },
    ]);
    expect(real.national).toEqual({ psoe: 3, pp: 2 });
    expect(real.totalSeats).toBe(5);
    expect(differingProvinces(runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family" }), real)).toEqual([]);
  });

  it("differingProvinces names the provinces where the published votes don't give the official seats", () => {
    // Official result says X won P1's third seat, which D'Hondt on these votes gives to PSOE
    const odd: Election = {
      ...TINY,
      provinces: [
        {
          ...TINY.provinces[0]!,
          lists: [
            { id: "PSOE", votes: 50, seats: 1 },
            { id: "PP", votes: 40, seats: 1 },
            { id: "X", votes: 10, seats: 1 },
          ],
        },
        TINY.provinces[1]!,
      ],
    };
    expect(differingProvinces(runScenario(odd, CURRENT_SYSTEM), officialResult(odd, "as-ran"))).toEqual(["P1"]);
  });
});

describe("nationalVotes", () => {
  it("sums votes across provinces by list or by family", () => {
    expect(nationalVotes(TINY, "as-ran")).toEqual({ PSOE: 50, PP: 75, X: 30, PSC: 45 });
    expect(nationalVotes(TINY, "family")).toEqual({ psoe: 95, pp: 75, "other:X": 30 });
  });
});

describe("gallagher", () => {
  it("hand-computed: votes 50/30/20 %, seats 60/30/10 % → sqrt((100 + 0 + 100) / 2) = 10", () => {
    expect(gallagher({ A: 50, B: 30, C: 20 }, { A: 6, B: 3, C: 1 })).toBeCloseTo(10, 10);
  });

  it("is 0 when seat shares equal vote shares", () => {
    expect(gallagher({ A: 200, B: 100 }, { A: 2, B: 1 })).toBe(0);
  });

  it("counts parties with votes but no seats", () => {
    // votes 90/10, seats 100/0 → sqrt((100 + 100) / 2) = 10
    expect(gallagher({ A: 90, B: 10 }, { A: 1 })).toBeCloseTo(10, 10);
  });
});

describe("regression against official data", () => {
  const dir = new URL("../../data/congreso/", import.meta.url);
  const index: { id: string }[] = JSON.parse(readFileSync(new URL("index.json", dir), "utf8"));
  const known: Record<string, string> = JSON.parse(
    readFileSync(new URL("../../pipeline/known_anomalies.json", import.meta.url), "utf8"),
  );

  it.each(index.map((e) => e.id))("%s: 350 province + 50 national seats = 400; all-national 350 = 350", (id) => {
    const election: Election = JSON.parse(readFileSync(new URL(`${id}.json`, dir), "utf8"));
    for (const grouping of ["as-ran", "family"] as const) {
      expect(
        runScenario(election, { ...CURRENT_SYSTEM, grouping, seats: { provincial: 350, national: 50, minimum: 2 } })
          .totalSeats,
      ).toBe(400);
      expect(
        runScenario(election, {
          ...CURRENT_SYSTEM,
          grouping,
          threshold: { pct: 0, scope: "national" },
          seats: { provincial: 0, national: 350, minimum: 2 },
        }).totalSeats,
      ).toBe(350);
    }
  });

  it("2023: 300 province + 50 national seats keeps 350 deputies (re-apportioned with INE population)", () => {
    const election: Election = JSON.parse(readFileSync(new URL("2023.json", dir), "utf8"));
    const pop = JSON.parse(readFileSync(new URL("../population.json", dir), "utf8")).years["2022"];
    const r = runScenario(
      election,
      { ...CURRENT_SYSTEM, grouping: "family", seats: { provincial: 300, national: 50, minimum: 2 } },
      pop,
    );
    expect(r.totalSeats).toBe(350);
    expect(r.districts.filter((d) => d.code !== "compensation").reduce((a, d) => a + d.seatsAvailable, 0)).toBe(300);
  });

  it.each(index.map((e) => e.id))("%s: current system reproduces the official seats per province", (id) => {
    const election: Election = JSON.parse(readFileSync(new URL(`${id}.json`, dir), "utf8"));
    const r = runScenario(election, CURRENT_SYSTEM);
    expect(r.totalSeats).toBe(350);
    for (const [i, p] of election.provinces.entries()) {
      if (`${id}/${p.code}` in known) continue;
      const official = Object.fromEntries(p.lists.filter((l) => l.seats > 0).map((l) => [l.id, l.seats]));
      expect(r.districts[i]!.seats, p.name).toEqual(official);
    }
  });
});

describe("seats: split between province seats and national (compensatory) seats", () => {
  const population = { "1": 300, "2": 100 };
  const split = (provincial: number, national: number, minimum = 2) => ({ provincial, national, minimum });

  it("official province seats + national seats tops each party up to its Sainte-Laguë share", () => {
    // provincial 5 = official (P1 3, P2 2) → districts psoe 3, pp 2 · votes psoe 95, pp 75, X 30 · 3 national → 8
    // SL 8: 95 ps, 75 pp, 31.7 ps, 30 X, 25 pp, 19 ps, 15 pp, 13.6 ps → psoe 4, pp 3, X 1
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family", seats: split(5, 3) });
    expect(r.national).toEqual({ psoe: 4, pp: 3, "other:X": 1 });
    expect(r.totalSeats).toBe(8);
    expect(r.districts.at(-1)).toMatchObject({ code: "compensation", seats: { psoe: 1, pp: 1, "other:X": 1 } });
  });

  it("all seats national: pure Sainte-Laguë over national votes, no provinces", () => {
    // SL 5: 95 ps, 75 pp, 31.7 ps, 30 X, 25 pp → psoe 2, pp 2, X 1
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family", seats: split(0, 5) });
    expect(r.national).toEqual({ psoe: 2, pp: 2, "other:X": 1 });
    expect(r.districts.map((d) => d.code)).toEqual(["compensation"]);
  });

  it("province seats different from the official total are re-apportioned by population", () => {
    // 6 province seats, minimum 1 → 4 by population (quota 100): P1 4, P2 2 · D'Hondt → psoe 3, pp 3
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family", seats: split(6, 0, 1) }, population);
    expect(r.districts.map((d) => d.seatsAvailable)).toEqual([4, 2]);
    expect(r.national).toEqual({ psoe: 3, pp: 3 });
  });

  it("the minimum shrinks when there aren't enough province seats for it", () => {
    // 3 seats over 2 provinces can't give 2 each → minimum 1: P1 1+1, P2 1+0
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, seats: split(3, 0, 2) }, population);
    expect(r.districts.map((d) => d.seatsAvailable)).toEqual([2, 1]);
  });

  it("re-apportioning without population data throws", () => {
    expect(() => runScenario(TINY, { ...CURRENT_SYSTEM, seats: split(4, 1) })).toThrow(/population/i);
  });

  it("a national district uses provincial + national as its size", () => {
    // D'Hondt 10 over psoe 95, pp 75, X 30 → psoe 5, pp 4, X 1
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, districts: "national", grouping: "family", seats: split(7, 3) });
    expect(r.national).toEqual({ psoe: 5, pp: 4, "other:X": 1 });
  });

  it("an overhang party keeps its district seats; the top-ups go to the others", () => {
    // winner-takes-all: psoe 5. Share of 8 would be 4 → overhang. 3 left among pp/X: 75 pp, 30 X, 25 pp
    const r = runScenario(TINY, {
      ...CURRENT_SYSTEM,
      method: "winner-takes-all",
      grouping: "family",
      seats: split(5, 3),
    });
    expect(r.national).toEqual({ psoe: 5, pp: 2, "other:X": 1 });
    expect(r.totalSeats).toBe(8);
  });

  it("a party under the national threshold keeps its district seats, and they leave the pool (regression)", () => {
    // P1 (3): A 60, B 40 → A 2, B 1 · P2 (1): R 15, A 5 → R 1. National A 65, B 40, R 15 (12.5%).
    // 15%: R keeps 1 seat, no top-ups. Pool 4 + 2 − 1 = 5 by SL: 65 A, 40 B, 21.7 A, 13.3 B, 13 A → A 3, B 2
    const REGIONAL: Election = {
      id: "regional",
      date: "2000-01-01",
      parties: {
        A: { name: "A", siglas: "A", family: "a" },
        B: { name: "B", siglas: "B", family: "b" },
        R: { name: "R", siglas: "R", family: "r" },
      },
      provinces: [
        {
          code: 1,
          name: "P1",
          seats: 3,
          valid: 100,
          lists: [
            { id: "A", votes: 60, seats: 2 },
            { id: "B", votes: 40, seats: 1 },
          ],
        },
        {
          code: 2,
          name: "P2",
          seats: 1,
          valid: 20,
          lists: [
            { id: "R", votes: 15, seats: 1 },
            { id: "A", votes: 5, seats: 0 },
          ],
        },
      ],
    };
    const r = runScenario(REGIONAL, {
      ...CURRENT_SYSTEM,
      threshold: { pct: 15, scope: "district" },
      seats: split(4, 2),
    });
    expect(r.national).toEqual({ A: 3, B: 2, R: 1 });
    expect(r.totalSeats).toBe(6);
  });

  it("the national threshold for top-ups is the scenario's threshold %", () => {
    const r = runScenario(TINY, {
      ...CURRENT_SYSTEM,
      grouping: "family",
      threshold: { pct: 16, scope: "district" },
      seats: split(5, 3),
    });
    expect(r.national["other:X"]).toBeUndefined();
    expect(r.totalSeats).toBe(8);
  });

  it("reports which seats are national, per party", () => {
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family", seats: split(5, 3) });
    expect(r.nationalSeats).toEqual({ psoe: 1, pp: 1, "other:X": 1 });
    expect(runScenario(TINY, CURRENT_SYSTEM).nationalSeats).toEqual({});
  });
});
