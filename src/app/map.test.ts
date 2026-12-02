import { describe, expect, it } from "vitest";
import { CURRENT_SYSTEM, runScenario, type Election } from "../engine/scenario";
import { changeShare, provinceViews } from "./map";

/**
 * Hand-made election. PSOE and PSC are separate lists of the same family.
 *   P1 (3 seats): PSOE 50, PP 40, X 10   → real seats PSOE 2, PP 1
 *   P2 (2 seats): PSC 45, PP 35, X 20    → real seats PSC 1, PP 1
 *   P3 (2 seats): PP 50, PSOE 50          → real seats PP 1, PSOE 1 (a tie in votes)
 */
const E: Election = {
  id: "t",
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
    {
      code: 3,
      name: "P3",
      seats: 2,
      valid: 100,
      lists: [
        { id: "PP", votes: 50, seats: 1 },
        { id: "PSOE", votes: 50, seats: 1 },
      ],
    },
  ],
};

describe("provinceViews", () => {
  it("current system: same seats as the real result, nothing changes", () => {
    const v = provinceViews(E, runScenario(E, CURRENT_SYSTEM), "as-ran");
    expect(v.get(1)).toEqual({
      code: 1,
      seats: { PSOE: 2, PP: 1 },
      official: { PSOE: 2, PP: 1 },
      winner: "PSOE",
      officialWinner: "PSOE",
      changed: 0,
      deltas: [],
      gainer: null,
    });
    expect(v.get(2)!.changed).toBe(0);
    expect([...v.keys()]).toEqual([1, 2, 3]);
  });

  it("winner is the list with most seats; a seat tie goes to more votes in the province", () => {
    // P2: PSC 1, PP 1 → PSC has more votes (45 > 35)
    const v = provinceViews(E, runScenario(E, CURRENT_SYSTEM), "as-ran");
    expect(v.get(2)!.winner).toBe("PSC");
  });

  it("a full tie (seats and votes) has no winner", () => {
    const v = provinceViews(E, runScenario(E, CURRENT_SYSTEM), "as-ran");
    expect(v.get(3)!.winner).toBeNull();
    expect(v.get(3)!.officialWinner).toBeNull();
  });

  it("winner takes all: counts the seats that change party", () => {
    const r = runScenario(E, {
      ...CURRENT_SYSTEM,
      method: "winner-takes-all",
      threshold: { pct: 0, scope: "district" },
    });
    const v = provinceViews(E, r, "as-ran");
    // P1: PSOE 3 (was 2+1) → PP's seat moves to PSOE
    expect(v.get(1)).toMatchObject({ seats: { PSOE: 3 }, winner: "PSOE", changed: 1 });
    // P2: PSC 2 (was 1+1)
    expect(v.get(2)).toMatchObject({ seats: { PSC: 2 }, changed: 1 });
  });

  it("grouped by family: PSOE and PSC count as one", () => {
    const v = provinceViews(E, runScenario(E, { ...CURRENT_SYSTEM, grouping: "family" }), "family");
    expect(v.get(2)).toMatchObject({ seats: { psoe: 1, pp: 1 }, official: { psoe: 1, pp: 1 }, winner: "psoe" });
  });

  it("fewer seats in a province: lost seats count as changes", () => {
    // P1 shrinks from 3 to 2 seats: PSOE 1, PP 1 → PSOE lost one.
    const r = runScenario(E, CURRENT_SYSTEM);
    r.districts[0]!.seats = { PSOE: 1, PP: 1 };
    expect(provinceViews(E, r, "as-ran").get(1)!.changed).toBe(1);
  });

  it("a single national district has no province results", () => {
    const r = runScenario(E, { ...CURRENT_SYSTEM, districts: "national" });
    expect(provinceViews(E, r, "as-ran").size).toBe(0);
  });

  it("national compensatory seats are not shown per province", () => {
    const r = runScenario(E, { ...CURRENT_SYSTEM, seats: { provincial: 7, national: 2, minimum: 2 } });
    const v = provinceViews(E, r, "as-ran");
    expect([...v.keys()]).toEqual([1, 2, 3]);
  });
});

describe("deltas and gainer", () => {
  const wta = runScenario(E, {
    ...CURRENT_SYSTEM,
    method: "winner-takes-all",
    threshold: { pct: 0, scope: "district" },
  });

  it("deltas vs the real result: gains first, then losses; unchanged parties left out", () => {
    // P1 real PSOE 2, PP 1 → scenario PSOE 3
    expect(provinceViews(E, wta, "as-ran").get(1)!.deltas).toEqual([
      { id: "PSOE", delta: 1 },
      { id: "PP", delta: -1 },
    ]);
  });

  it("losses are listed biggest first too", () => {
    // P1 real PSOE 2, PP 1 → X 3
    const r = runScenario(E, CURRENT_SYSTEM);
    r.districts[0]!.seats = { X: 3 };
    expect(provinceViews(E, r, "as-ran").get(1)!.deltas).toEqual([
      { id: "X", delta: 3 },
      { id: "PSOE", delta: -2 },
      { id: "PP", delta: -1 },
    ]);
  });

  it("gainer: the party that gains most seats in the province", () => {
    expect(provinceViews(E, wta, "as-ran").get(1)!.gainer).toBe("PSOE");
    expect(provinceViews(E, wta, "as-ran").get(2)!.gainer).toBe("PSC");
  });

  it("equal gains: the party with more votes in the province; full tie: none", () => {
    // P1 shrinks to 3 seats differently: PP +1, X +1, PSOE −2. PP has more votes (40 > 10).
    const r = runScenario(E, CURRENT_SYSTEM);
    r.districts[0]!.seats = { PSOE: 0, PP: 2, X: 1 };
    const v = provinceViews(E, r, "as-ran").get(1)!;
    expect(v.gainer).toBe("PP");
    expect(v.deltas).toEqual([
      { id: "PP", delta: 1 },
      { id: "X", delta: 1 },
      { id: "PSOE", delta: -2 },
    ]);
    // P3: PP and PSOE tied in votes; both gain 1 from a 4-seat province
    r.districts[2]!.seats = { PP: 2, PSOE: 2 };
    expect(provinceViews(E, r, "as-ran").get(3)!.gainer).toBeNull();
  });

  it("only losses (a province that shrinks): no gainer", () => {
    const r = runScenario(E, CURRENT_SYSTEM);
    r.districts[0]!.seats = { PSOE: 1, PP: 1 };
    const v = provinceViews(E, r, "as-ran").get(1)!;
    expect(v.gainer).toBeNull();
    expect(v.deltas).toEqual([{ id: "PSOE", delta: -1 }]);
  });
});

describe("changeShare", () => {
  it("share of the province's real seats that change party, capped at 1", () => {
    expect(changeShare({ changed: 0, official: { A: 2, B: 1 } })).toBe(0);
    expect(changeShare({ changed: 1, official: { A: 2, B: 2 } })).toBe(0.25);
    expect(changeShare({ changed: 5, official: { A: 2 } })).toBe(1);
    expect(changeShare({ changed: 0, official: {} })).toBe(0);
  });
});
