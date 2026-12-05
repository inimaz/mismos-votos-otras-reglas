import { describe, expect, it } from "vitest";
import { biggestSwings, majorityThreshold, minimalRangeCoalitions, seatRows } from "./analysis";

describe("majorityThreshold", () => {
  it.each([
    [350, 176],
    [351, 176],
    [5, 3],
    [4, 3],
    [1, 1],
  ])("%i seats → %i", (total, expected) => {
    expect(majorityThreshold(total)).toBe(expected);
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
    expect(biggestSwings(rows)).toEqual({
      gainer: { id: "A", seats: 150, official: 140, delta: 10 },
      loser: { id: "B", seats: 100, official: 112, delta: -12 },
    });
  });

  it("no change → neither", () => {
    expect(biggestSwings(seatRows({ A: 5 }, { A: 5 }))).toEqual({ gainer: undefined, loser: undefined });
  });

  it("equal swings: the bigger party wins the headline", () => {
    const rows = seatRows({ A: 100, B: 10, C: 5 }, { A: 98, B: 8, C: 9 });
    expect(biggestSwings(rows).gainer!.id).toBe("A");
  });
});

describe("minimalRangeCoalitions: every member needed, narrowest left–right span first", () => {
  // Line: A(lr 1, 40) · B(3, 30) · C(5, 20) · D(8, 60). 150 seats, majority 76.
  const seats = { A: 40, B: 30, C: 20, D: 60 };
  const lr = { A: 1, B: 3, C: 5, D: 8 };

  it("lists the minimal winning coalitions sorted by span", () => {
    // C+D 80 (span 3) · A+B+C 90 (span 4) · B+D 90 (span 5) · A+D 100 (span 7)
    // not minimal: B+C+D (drop C → 90), A+B+D (drop B → 100), …
    expect(minimalRangeCoalitions(seats, 76, lr)).toEqual([
      { members: ["C", "D"], seats: 80, span: 3 },
      { members: ["A", "B", "C"], seats: 90, span: 4 },
      { members: ["B", "D"], seats: 90, span: 5 },
      { members: ["A", "D"], seats: 100, span: 7 },
    ]);
  });

  it("a small party in between isn't added when it isn't needed (2023: Junts + PP + VOX, not + UPN)", () => {
    const r = minimalRangeCoalitions({ junts: 7, upn: 1, pp: 137, vox: 33, psoe: 121 }, 176, {
      junts: 6.5,
      upn: 7.5,
      pp: 8,
      vox: 9.5,
      psoe: 4,
    });
    expect(r[0]).toEqual({ members: ["junts", "pp", "vox"], seats: 177, span: 3 });
    expect(r.some((c) => c.members.includes("upn") && c.members.includes("junts"))).toBe(false);
  });

  it("an absolute majority stands alone (span 0)", () => {
    const r = minimalRangeCoalitions({ A: 10, B: 100, C: 40 }, 76, { A: 1, B: 5, C: 9 });
    expect(r[0]).toEqual({ members: ["B"], seats: 100, span: 0 });
    expect(r.filter((c) => c.members.includes("B"))).toHaveLength(1);
  });

  it("equal span: fewer parties first, then fewer seats", () => {
    // P(5,50) Q(5,30) R(5,30), majority 56: P+Q 80, P+R 80, Q+R 60 are all minimal, all span 0
    const r = minimalRangeCoalitions({ P: 50, Q: 30, R: 30 }, 56, { P: 5, Q: 5, R: 5 });
    // same span and size → fewest seats first (Q+R 60), then by id
    expect(r.map((c) => c.members.join("+"))).toEqual(["Q+R", "P+Q", "P+R"]);
  });

  it("returns nothing when nobody can reach the quota", () => {
    expect(minimalRangeCoalitions({ A: 10 }, 76, { A: 1 })).toEqual([]);
  });
});

describe("minimalRangeCoalitions: many small parties", () => {
  it("stops within its budget instead of freezing the page (33 lists, as in 2019-11 ungrouped)", () => {
    const seats: Record<string, number> = { a: 94, b: 85, c: 52, d: 13, e: 12, f: 9, g: 8, h: 8, i: 8, j: 7, k: 6 };
    for (let n = 0; n < 22; n++) seats[`s${n}`] = n < 10 ? 2 : 1;
    const t = performance.now();
    const r = minimalRangeCoalitions(seats, 176, {});
    expect(performance.now() - t).toBeLessThan(2000);
    expect(r.length).toBeGreaterThan(0);
    for (const c of r) expect(c.seats).toBeGreaterThanOrEqual(176);
  });
});
