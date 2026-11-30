import { describe, expect, it } from "vitest";
import { hemicycleLayout, seatOrder, seatSlots } from "./hemicycle";

describe("hemicycleLayout", () => {
  it.each([1, 5, 176, 350, 400])("places exactly %i seats", (n) => {
    expect(hemicycleLayout(n).seats).toHaveLength(n);
  });

  it("every seat lies in the upper half-ring between the inner and outer radius", () => {
    const { seats, inner, outer } = hemicycleLayout(350);
    for (const s of seats) {
      const r = Math.hypot(s.x, s.y);
      expect(s.y).toBeLessThanOrEqual(1e-9); // SVG: up is negative y
      expect(r).toBeGreaterThanOrEqual(inner - 1e-9);
      expect(r).toBeLessThanOrEqual(outer + 1e-9);
    }
  });

  it("seats are ordered left to right (angle from π down to 0)", () => {
    const angles = hemicycleLayout(350).seats.map((s) => Math.atan2(-s.y, s.x));
    for (let i = 1; i < angles.length; i++) expect(angles[i]!).toBeLessThanOrEqual(angles[i - 1]! + 1e-9);
  });

  it("seats don't overlap (centres at least 2 radii apart)", () => {
    const { seats, seatRadius } = hemicycleLayout(350);
    for (let i = 0; i < seats.length; i++)
      for (let j = i + 1; j < seats.length; j++)
        expect(Math.hypot(seats[i]!.x - seats[j]!.x, seats[i]!.y - seats[j]!.y)).toBeGreaterThanOrEqual(2 * seatRadius - 1e-6);
  });
});

describe("seatOrder", () => {
  it("expands seat counts into one id per seat, left (low lr) to right", () => {
    const order = seatOrder({ pp: 2, psoe: 3, vox: 1 }, { pp: 8, psoe: 4, vox: 9.5 });
    expect(order).toEqual(["psoe", "psoe", "psoe", "pp", "pp", "vox"]);
  });

  it("equal lr: more seats first, then id", () => {
    expect(seatOrder({ b: 1, a: 1, c: 2 }, { a: 5, b: 5, c: 5 })).toEqual(["c", "c", "a", "b"]);
  });
});

describe("seatSlots", () => {
  it("marks national seats; each party's national seats come last in its block", () => {
    expect(seatSlots({ psoe: 3, pp: 2 }, { psoe: 1 }, { psoe: 4, pp: 8 })).toEqual([
      { id: "psoe", national: false }, { id: "psoe", national: false }, { id: "psoe", national: true },
      { id: "pp", national: false }, { id: "pp", national: false },
    ]);
  });

  it("in a mixed chamber, a party with only national seats is all hollow", () => {
    expect(seatSlots({ x: 2, y: 1 }, { x: 2 }, { x: 1, y: 5 })).toEqual([
      { id: "x", national: true }, { id: "x", national: true }, { id: "y", national: false }]);
  });
});

describe("seatSlots: rings only make sense next to province seats", () => {
  it("when every seat is national, none is drawn as national", () => {
    expect(seatSlots({ x: 2, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }).every((s) => !s.national)).toBe(true);
  });
});
