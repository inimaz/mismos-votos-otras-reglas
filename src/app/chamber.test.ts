import { describe, expect, it } from "vitest";
import { effectiveSeats, normalizeSeats, seatsOf, withSplit, withTotal } from "./chamber";

const S = (provincial: number, national: number, minimum = 2) => ({ provincial, national, minimum });

describe("seatsOf / normalizeSeats", () => {
  it("no split means the official chamber: 350 province seats, 0 national, minimum 2", () => {
    expect(seatsOf(undefined)).toEqual(S(350, 0));
  });
  it("the official chamber normalizes back to undefined (clean URLs, preset matching)", () => {
    expect(normalizeSeats(S(350, 0))).toBeUndefined();
    expect(normalizeSeats(S(300, 50))).toEqual(S(300, 50));
  });
});

describe("withTotal: the total slider keeps the national seats and resizes the province part", () => {
  it("350 → 380 with 50 national: 330 + 50", () => {
    expect(withTotal(S(300, 50), 380)).toEqual(S(330, 50));
  });
  it("national seats are capped by the total", () => {
    expect(withTotal(S(0, 350), 320)).toEqual(S(0, 320));
  });
  it("from the official chamber, it grows the province part", () => {
    expect(withTotal(S(350, 0), 400)).toEqual(S(400, 0));
  });
});

describe("withTotal with locked provinces (elections without population data)", () => {
  it("from the official chamber, it adds national seats on top of the 350", () => {
    expect(withTotal(S(350, 0), 380, 350)).toEqual(S(350, 30));
  });
  it("it can take national seats away again", () => {
    expect(withTotal(S(350, 50), 370, 350)).toEqual(S(350, 20));
  });
  it("it never goes below the locked provinces", () => {
    expect(withTotal(S(350, 20), 320, 350)).toEqual(S(350, 0));
  });
  it("a stored province split that the lock overrides is replaced by the lock", () => {
    expect(withTotal(S(300, 50), 390, 350)).toEqual(S(350, 40));
  });
});

describe("withSplit: the divider moves seats between the two parts, total fixed", () => {
  it("350 total, divider at 300 → 300 + 50", () => {
    expect(withSplit(S(350, 0), 300)).toEqual(S(300, 50));
  });
  it("divider at 0 → all national", () => {
    expect(withSplit(S(300, 50), 0)).toEqual(S(0, 350));
  });
  it("a single province seat can't exist: 1 snaps to 0", () => {
    expect(withSplit(S(350, 0), 1)).toEqual(S(0, 350));
  });
});

describe("effectiveSeats: elections without population can't re-apportion provinces", () => {
  it("with population, anything goes", () => {
    expect(effectiveSeats(S(300, 50), true)).toEqual(S(300, 50));
  });
  it("without population, the province part falls back to the official 350 (national seats kept)", () => {
    expect(effectiveSeats(S(300, 50), false)).toEqual(S(350, 50));
  });
  it("…capping the total at 400", () => {
    expect(effectiveSeats(S(300, 100), false)).toEqual(S(350, 50));
  });
  it("all-national needs no population", () => {
    expect(effectiveSeats(S(0, 350), false)).toEqual(S(0, 350));
  });
  it("the official chamber stays undefined", () => {
    expect(effectiveSeats(undefined, false)).toBeUndefined();
  });
});
