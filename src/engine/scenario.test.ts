import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gallagher, nationalVotes, officialSeats, runScenario, CURRENT_SYSTEM, type Election } from "./scenario";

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
    { code: 1, name: "P1", seats: 3, valid: 100, lists: [
      { id: "PSOE", votes: 50, seats: 2 }, { id: "PP", votes: 40, seats: 1 }, { id: "X", votes: 10, seats: 0 }] },
    { code: 2, name: "P2", seats: 2, valid: 100, lists: [
      { id: "PSC", votes: 45, seats: 1 }, { id: "PP", votes: 35, seats: 1 }, { id: "X", votes: 20, seats: 0 }] },
  ],
};

describe("runScenario", () => {
  it("current system: D'Hondt per province with a 3% threshold", () => {
    // P1: 50,40,25 → PSOE 2 PP 1 · P2: 45,35 → PSC 1 PP 1
    const r = runScenario(TINY, CURRENT_SYSTEM);
    expect(r.districts.map((d) => d.seats)).toEqual([{ PSOE: 2, PP: 1 }, { PSC: 1, PP: 1 }]);
    expect(r.national).toEqual({ PSOE: 2, PP: 2, PSC: 1 });
    expect(r.totalSeats).toBe(5);
  });

  it("grouping by family merges PSC into PSOE", () => {
    const r = runScenario(TINY, { ...CURRENT_SYSTEM, grouping: "family" });
    expect(r.national).toEqual({ psoe: 3, pp: 2 });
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
    const hare = { ...CURRENT_SYSTEM, method: "hare" as const, districts: "national" as const, grouping: "family" as const };
    expect(runScenario(TINY, { ...hare, threshold: { pct: 15, scope: "national" } }).national["other:X"]).toBe(1);
    expect(runScenario(TINY, { ...hare, threshold: { pct: 16, scope: "national" } }).national["other:X"]).toBeUndefined();
  });

  it("officialSeats returns the real result in the same shape", () => {
    expect(officialSeats(TINY, "as-ran")).toEqual({ PSOE: 2, PP: 2, PSC: 1 });
    expect(officialSeats(TINY, "family")).toEqual({ psoe: 3, pp: 2 });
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
    readFileSync(new URL("../../pipeline/known_anomalies.json", import.meta.url), "utf8"));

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
