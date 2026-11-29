import { describe, expect, it } from "vitest";
import { allocate, applyThreshold, winnerTakesAll } from "./methods";

// Textbook case (hand-computed): total 230,000 votes, 8 seats.
const TEXTBOOK = { A: 100_000, B: 80_000, C: 30_000, D: 20_000 };

describe("D'Hondt", () => {
  it("textbook example: quotients A 100k,50k,33.3k,25k · B 80k,40k,26.7k · C 30k → A4 B3 C1", () => {
    expect(allocate("dhondt", TEXTBOOK, 8)).toEqual({ seats: { A: 4, B: 3, C: 1 }, lastSeatTie: false });
  });

  it("a single list takes every seat", () => {
    expect(allocate("dhondt", { A: 10 }, 5).seats).toEqual({ A: 5 });
  });

  it("zero seats gives an empty result", () => {
    expect(allocate("dhondt", TEXTBOOK, 0).seats).toEqual({});
  });

  it("lists with zero votes never win while another list has votes", () => {
    expect(allocate("dhondt", { A: 10, B: 0 }, 3).seats).toEqual({ A: 3 });
  });

  it("throws when nobody has votes", () => {
    expect(() => allocate("dhondt", { A: 0 }, 2)).toThrow();
  });

  it("reproduces a real province: Madrid 2023 (37 seats)", () => {
    // Official seats (Ministerio del Interior): PP 16, PSOE 10, SUMAR 6, VOX 5. Lists under 3% left out.
    const madrid = { PP: 1_463_183, PSOE: 1_004_599, SUMAR: 557_780, VOX: 506_164 };
    expect(allocate("dhondt", madrid, 37).seats).toEqual({ PP: 16, PSOE: 10, SUMAR: 6, VOX: 5 });
  });
});

describe("tie-breaking (deterministic)", () => {
  it("equal quotients: the list with more total votes wins (A/2 = B/1 = 100)", () => {
    expect(allocate("dhondt", { A: 200, B: 100 }, 2)).toEqual({ seats: { A: 2 }, lastSeatTie: true });
  });

  it("equal votes too: the earlier id wins, regardless of input order", () => {
    expect(allocate("dhondt", { B: 100, A: 100 }, 1)).toEqual({ seats: { A: 1 }, lastSeatTie: true });
  });

  it("a tie that doesn't decide the last seat is not flagged", () => {
    // Sainte-Laguë: A/5 = D/1 = 20,000 are seats 6 and 7 of 8, both win
    expect(allocate("sainte-lague", TEXTBOOK, 8).lastSeatTie).toBe(false);
  });
});

describe("Sainte-Laguë", () => {
  it("textbook example: divisors 1,3,5 → A3 B3 C1 D1", () => {
    // 100k A, 80k B, 33.3k A, 30k C, 26.7k B, 20k A, 20k D, 16k B
    expect(allocate("sainte-lague", TEXTBOOK, 8).seats).toEqual({ A: 3, B: 3, C: 1, D: 1 });
  });
});

describe("largest remainder", () => {
  it("Hare: quota 28,750 → floors A3 B2 C1 D0, remainders go to B (.78) and D (.70)", () => {
    expect(allocate("hare", TEXTBOOK, 8).seats).toEqual({ A: 3, B: 3, C: 1, D: 1 });
  });

  it("Droop: quota floor(230000/9)+1 = 25,556 → floors A3 B3 C1, remainder to A (23,332 votes)", () => {
    expect(allocate("droop", TEXTBOOK, 8).seats).toEqual({ A: 4, B: 3, C: 1 });
  });

  it("Hare and D'Hondt differ on the same votes (D'Hondt favours the biggest list)", () => {
    expect(allocate("hare", TEXTBOOK, 8).seats).not.toEqual(allocate("dhondt", TEXTBOOK, 8).seats);
  });

  it("always hands out exactly the number of seats", () => {
    const votes = { A: 1, B: 1, C: 1 };
    for (const m of ["hare", "droop"] as const) {
      const total = Object.values(allocate(m, votes, 7).seats).reduce((a, b) => a + b, 0);
      expect(total).toBe(7);
    }
  });
});

describe("applyThreshold", () => {
  // valid = 1000 (990 to lists + 10 blank); 3% = 30 votes
  const votes = { A: 931, B: 30, C: 29 };

  it("keeps lists at or above the % of valid votes (blank votes count toward the base)", () => {
    expect(applyThreshold(votes, 1000, 3)).toEqual({ A: 931, B: 30 });
  });

  it("0% keeps everything", () => {
    expect(applyThreshold(votes, 1000, 0)).toEqual(votes);
  });

  it("5% removes more", () => {
    expect(applyThreshold(votes, 1000, 5)).toEqual({ A: 931 });
  });
});

describe("winnerTakesAll", () => {
  it("the most-voted list gets every seat", () => {
    expect(winnerTakesAll(TEXTBOOK, 7)).toEqual({ seats: { A: 7 }, lastSeatTie: false });
  });

  it("ties go to the earlier id and are flagged", () => {
    expect(winnerTakesAll({ B: 5, A: 5 }, 2)).toEqual({ seats: { A: 2 }, lastSeatTie: true });
  });

  it("is also available through allocate()", () => {
    expect(allocate("winner-takes-all", TEXTBOOK, 3).seats).toEqual({ A: 3 });
  });
});
