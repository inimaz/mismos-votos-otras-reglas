import { describe, expect, it } from "vitest";
import { CURRENT_SYSTEM } from "../engine/scenario";
import { DEFAULT_STATE, decodeState, encodeState, type AppState } from "./url";

describe("URL state (shareable links)", () => {
  const custom: AppState = {
    election: "2019-11",
    scenario: { method: "sainte-lague", districts: "national", threshold: { pct: 5, scope: "national" }, grouping: "family" },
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
