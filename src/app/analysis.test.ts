import { describe, expect, it } from "vitest";
import { biggestSwings, majorityThreshold, minimalWinningCoalitions, seatRows } from "./analysis";

describe("majorityThreshold", () => {
  it.each([[350, 176], [351, 176], [5, 3], [4, 3], [1, 1]])("%i seats → %i", (total, expected) => {
    expect(majorityThreshold(total)).toBe(expected);
  });
});

describe("minimalWinningCoalitions", () => {
  // Hand-checked with quota 176: a coalition is minimal if dropping any member loses the majority.
  const seats = { A: 150, B: 100, C: 60, D: 40 };

  it("lists every minimal coalition, smallest first, then by fewest seats", () => {
    // A+D 190, A+C 210, A+B 250 (pairs) · B+C+D 200 (triple). A+B+C is not minimal (drop C → 250).
    expect(minimalWinningCoalitions(seats, 176)).toEqual([
      { members: ["A", "D"], seats: 190 },
      { members: ["A", "C"], seats: 210 },
      { members: ["A", "B"], seats: 250 },
      { members: ["B", "C", "D"], seats: 200 },
    ]);
  });

  it("an absolute majority is the only coalition that includes that party", () => {
    const r = minimalWinningCoalitions({ A: 200, B: 100, C: 50 }, 176);
    expect(r[0]).toEqual({ members: ["A"], seats: 200 });
    expect(r.filter((c) => c.members.includes("A"))).toHaveLength(1);
  });

  it("members are listed by seats, largest first", () => {
    expect(minimalWinningCoalitions({ small: 30, big: 160 }, 176)[0]!.members).toEqual(["big", "small"]);
  });

  it("respects maxSize", () => {
    expect(minimalWinningCoalitions(seats, 176, 2).every((c) => c.members.length <= 2)).toBe(true);
  });

  it("returns nothing when no coalition reaches the quota", () => {
    expect(minimalWinningCoalitions({ A: 10 }, 176)).toEqual([]);
  });
});

describe("seatRows", () => {
  it("joins scenario and official seats, with the change; sorted by scenario seats, then official", () => {
    expect(seatRows({ PP: 140, PSOE: 120, X: 2 }, { PP: 137, PSOE: 121, Y: 3, Z: 1 })).toEqual([
      { id: "PP", seats: 140, official: 137, delta: 3 },
      { id: "PSOE", seats: 120, official: 121, delta: -1 },
      { id: "X", seats: 2, official: 0, delta: 2 },
      { id: "Y", seats: 0, official: 3, delta: -3 },
      { id: "Z", seats: 0, official: 1, delta: -1 },
    ]);
  });
});

describe("biggestSwings", () => {
  it("finds the biggest gainer and the biggest loser", () => {
    const rows = seatRows({ A: 150, B: 100, C: 20 }, { A: 140, B: 112, C: 18 });
    expect(biggestSwings(rows)).toEqual({ gainer: { id: "A", seats: 150, official: 140, delta: 10 },
                                          loser: { id: "B", seats: 100, official: 112, delta: -12 } });
  });

  it("no change → neither", () => {
    expect(biggestSwings(seatRows({ A: 5 }, { A: 5 }))).toEqual({ gainer: undefined, loser: undefined });
  });

  it("equal swings: the bigger party wins the headline", () => {
    const rows = seatRows({ A: 100, B: 10, C: 5 }, { A: 98, B: 8, C: 9 });
    expect(biggestSwings(rows).gainer!.id).toBe("A");
  });
});
