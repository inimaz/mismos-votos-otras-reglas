import { describe, expect, it } from "vitest";
import { seatLabel, type Family } from "./labels";

const families: Record<string, Family> = {
  pp: {
    name: "PP",
    color: "#1D84CE",
    lr: 8,
    era: { "1977": "AP", "1979": "CD", "1982": "AP-PDP", "1986": "CP", "1989": "PP" },
  },
  psoe: { name: "PSOE", color: "#E30613", lr: 4 },
};
const parties = { "PARTIDO POPULAR - PP": { name: "PARTIDO POPULAR", siglas: "P.P.", family: "pp" } };

describe("seatLabel", () => {
  it("family mode uses the era name in force that year", () => {
    expect(seatLabel("pp", "family", 1977, families, parties)).toBe("AP");
    expect(seatLabel("pp", "family", 1984, families, parties)).toBe("AP-PDP");
    expect(seatLabel("pp", "family", 2023, families, parties)).toBe("PP");
  });

  it("family mode without eras uses the family name", () => {
    expect(seatLabel("psoe", "family", 2023, families, parties)).toBe("PSOE");
  });

  it("as-ran mode uses the list's acronym", () => {
    expect(seatLabel("PARTIDO POPULAR - PP", "as-ran", 2008, families, parties)).toBe("P.P.");
  });

  it("unknown ids fall back to the id", () => {
    expect(seatLabel("other:XYZ", "family", 2023, { ...families }, parties)).toBe("other:XYZ");
  });
});
