import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apportion, LOREG } from "./apportion";

describe("apportion (LOREG art. 162)", () => {
  // Hand-computed: 5 provinces + 2 single-seat cities, 20 seats, minimum 2.
  // Fixed: 5×2 + 2×1 = 12 → 8 by population. Quota = 1000/8 = 125.
  // A 4.0, B 2.4, C 0.8, D 0.48, E 0.32 → floors 4,2,0,0,0 (6); remainders → C, D.
  const pops = { A: 500, B: 300, C: 100, D: 60, E: 40, X: 999, Y: 1 };
  const rule = { total: 20, minimum: 2, singleSeat: ["X", "Y"] };

  it("hand-computed example", () => {
    expect(apportion(pops, rule)).toEqual({ A: 6, B: 4, C: 3, D: 3, E: 2, X: 1, Y: 1 });
  });

  it("single-seat districts keep 1 seat whatever their population, and are left out of the quota", () => {
    const r = apportion({ ...pops, X: 10_000_000 }, rule);
    expect(r.X).toBe(1);
    expect(r).toEqual(apportion(pops, rule));
  });

  it("minimum 0: purely proportional to population", () => {
    // 18 seats by population over 1000 → quota 55.6: A 9, B 5.4, C 1.8, D 1.08, E 0.72
    // floors 9,5,1,1,0 = 16; remainders C .8, E .72 → A 9, B 5, C 2, D 1, E 1
    expect(apportion(pops, { ...rule, minimum: 0 })).toEqual({ A: 9, B: 5, C: 2, D: 1, E: 1, X: 1, Y: 1 });
  });

  it("always hands out exactly the total", () => {
    for (const total of [12, 13, 50, 400]) {
      const r = apportion(pops, { ...rule, total });
      expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("single-seat districts that aren't in the data don't reserve seats (regression)", () => {
    // LOREG lists Ceuta/Melilla, but these two provinces are the whole map: 6 = 1+1 minimum + 4 by population
    expect(apportion({ "1": 300, "2": 100 }, { ...LOREG, total: 6, minimum: 1 })).toEqual({ "1": 4, "2": 2 });
  });

  it("throws when the minimums alone exceed the total", () => {
    expect(() => apportion(pops, { ...rule, total: 11 })).toThrow();
  });

  it("LOREG constant: 350 seats, minimum 2, Ceuta (51) and Melilla (52) 1 each", () => {
    expect(LOREG).toEqual({ total: 350, minimum: 2, singleSeat: ["51", "52"] });
  });
});

describe("regression: official seats per province from INE population", () => {
  const root = new URL("../../data/", import.meta.url);
  const pop = JSON.parse(readFileSync(new URL("population.json", root), "utf8"));
  const conv = JSON.parse(readFileSync(new URL("congreso/apportionment.json", root), "utf8"));
  const withPopulation = Object.entries(conv.elections as Record<string, { population_year: number | null }>).filter(
    ([, c]) => c.population_year !== null && String(c.population_year) in pop.years,
  );

  it("covers every election from 1996 on", () => {
    expect(withPopulation.map(([id]) => id).sort()).toEqual([
      "1996",
      "2000",
      "2004",
      "2008",
      "2011",
      "2015",
      "2016",
      "2019-04",
      "2019-11",
      "2023",
    ]);
  });

  it.each(withPopulation)("%s: LOREG on INE population reproduces the official seats", (id, c) => {
    const election = JSON.parse(readFileSync(new URL(`congreso/${id}.json`, root), "utf8"));
    const official = Object.fromEntries(
      election.provinces.map((p: { code: number; seats: number }) => [String(p.code), p.seats]),
    );
    expect(apportion(pop.years[String(c.population_year)], LOREG)).toEqual(official);
  });
});
