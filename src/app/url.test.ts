import { describe, expect, it } from "vitest";
import { CURRENT_SYSTEM } from "../engine/scenario";
import { DEFAULT_STATE, decodeState, encodeState, type AppState } from "./url";

describe("URL state (shareable links)", () => {
  const custom: AppState = {
    election: "2019-11",
    scenario: {
      method: "sainte-lague",
      districts: "national",
      threshold: { pct: 5, scope: "national" },
      grouping: "family",
    },
  };

  it("round-trips any state", () => {
    expect(decodeState(encodeState(custom))).toEqual(custom);
  });

  it("encodes compactly and readably", () => {
    expect(encodeState(custom)).toBe("e=2019-11&m=sainte-lague&d=national&t=5&ts=national&g=family");
  });

  it("empty hash gives the default (latest election, current system, grouped by family)", () => {
    expect(decodeState("")).toEqual(DEFAULT_STATE);
    expect(DEFAULT_STATE.scenario).toEqual({ ...CURRENT_SYSTEM, grouping: "family" });
  });

  it("ignores invalid values field by field", () => {
    const s = decodeState("e=2019-11&m=nonsense&t=-4&g=family");
    expect(s.election).toBe("2019-11");
    expect(s.scenario.method).toBe(DEFAULT_STATE.scenario.method);
    expect(s.scenario.threshold.pct).toBe(DEFAULT_STATE.scenario.threshold.pct);
  });

  it("accepts a leading #", () => {
    expect(decodeState("#" + encodeState(custom))).toEqual(custom);
  });
});

describe("URL state: province / national seat split", () => {
  const base = DEFAULT_STATE;
  const withSeats = (provincial: number, national: number, minimum = 2): AppState => ({
    ...base,
    scenario: { ...base.scenario, seats: { provincial, national, minimum } },
  });

  it("the official chamber adds nothing to the URL", () => {
    expect(encodeState(base)).not.toMatch(/(^|&)(p|c|min)=/);
  });

  it("round-trips the split", () => {
    expect(encodeState(withSeats(300, 50, 1))).toMatch(/p=300&c=50&min=1$/);
    expect(decodeState(encodeState(withSeats(300, 50, 1)))).toEqual(withSeats(300, 50, 1));
    expect(decodeState(encodeState(withSeats(0, 350)))).toEqual(withSeats(0, 350));
  });

  it("the total must stay within the Constitution's 300–400; minimum 0–4", () => {
    expect(decodeState("p=250&c=40&min=2").scenario.seats).toBeUndefined(); // 290
    expect(decodeState("p=360&c=50&min=2").scenario.seats).toBeUndefined(); // 410
    expect(decodeState("p=350&c=50&min=5").scenario.seats).toBeUndefined();
    expect(decodeState("p=1&c=349&min=0").scenario.seats).toBeUndefined(); // 1 province seat can't exist
    expect(decodeState("p=350&c=50&min=2").scenario.seats).toEqual({ provincial: 350, national: 50, minimum: 2 });
  });
});

describe("URL state: hero view", () => {
  const base = DEFAULT_STATE;

  it("the default (hemicycle) adds nothing to the URL", () => {
    expect(encodeState(base)).not.toMatch(/(^|&)(v|mm)=/);
    expect(decodeState(encodeState(base))).not.toHaveProperty("view");
  });

  it("round-trips the map view and its mode", () => {
    const map: AppState = { ...base, view: "map" };
    const change: AppState = { ...base, view: "map", mapMode: "change" };
    expect(encodeState(map)).toMatch(/&v=map$/);
    expect(encodeState(change)).toMatch(/&v=map&mm=change$/);
    expect(decodeState(encodeState(map))).toEqual(map);
    expect(decodeState(encodeState(change))).toEqual(change);
  });

  it("the map mode only counts with the map view; unknown values are ignored", () => {
    expect(encodeState({ ...base, mapMode: "change" })).not.toMatch(/mm=/);
    expect(decodeState("mm=change")).not.toHaveProperty("mapMode");
    expect(decodeState("v=globe")).not.toHaveProperty("view");
  });
});
