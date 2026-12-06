import { describe, expect, it } from "vitest";
import { allocate } from "../engine/methods";
import {
  clearRounds,
  divisor,
  GAME_METHODS as METHODS,
  makePuzzle,
  mulberry32,
  proportional,
  quota,
  rounds,
  seatsAfter,
} from "./game";

describe("divisors", () => {
  it("D'Hondt divides by 1, 2, 3…; Sainte-Laguë by 1, 3, 5…", () => {
    expect([0, 1, 2, 3].map((w) => divisor("dhondt", w))).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3].map((w) => divisor("sainte-lague", w))).toEqual([1, 3, 5, 7]);
  });

  it("winner-takes-all never divides", () => {
    expect([0, 1, 2, 3].map((w) => divisor("winner-takes-all", w))).toEqual([1, 1, 1, 1]);
  });
});

describe("rounds: one seat at a time, to the highest quotient", () => {
  // Hand-computed. 5 seats; A 50 000, B 30 000, C 15 000.
  // D'Hondt scores: A 50 000, 25 000, 16 667, 12 500 · B 30 000, 15 000 · C 15 000
  //   seats in order: A (50k), B (30k), A (25k), A (16.7k), then B 15 000 vs C 15 000: tie, B has more votes.
  // Sainte-Laguë: A 50 000, 16 667, 10 000 · B 30 000, 10 000 · C 15 000, 5 000
  //   seats in order: A (50k), B (30k), A (16.7k), C (15k), then A 10 000 vs B 10 000: tie, A has more votes.
  const votes = { A: 50_000, B: 30_000, C: 15_000 };

  it("D'Hondt order and scores", () => {
    const r = rounds("dhondt", votes, 5);
    expect(r.map((x) => x.winner)).toEqual(["A", "B", "A", "A", "B"]);
    expect(r[2]!.scores).toEqual({ A: 25_000, B: 15_000, C: 15_000 });
    expect(r[4]!.tie).toBe(true);
  });

  it("Sainte-Laguë order", () => {
    expect(rounds("sainte-lague", votes, 5).map((x) => x.winner)).toEqual(["A", "B", "A", "C", "A"]);
  });

  it("winner-takes-all: every seat to the most voted", () => {
    const r = rounds("winner-takes-all", votes, 5);
    expect(r.map((x) => x.winner)).toEqual(["A", "A", "A", "A", "A"]);
    expect(r[4]!.scores).toEqual(votes);
  });

  // Hare: quota 95 000 / 5 = 19 000. A 50 000 = 2 quotas + 12 000; B 30 000 = 1 + 11 000; C 15 000 = 0 + 15 000.
  //   Full quotas first: A (50k), A (31k, still above B's 30k), B (30k). Then the remainders: C 15k, A 12k.
  it("Hare: each seat won subtracts a quota", () => {
    expect(quota("hare", votes, 5)).toBe(19_000);
    const r = rounds("hare", votes, 5);
    expect(r.map((x) => x.winner)).toEqual(["A", "A", "B", "C", "A"]);
    expect(r[3]!.scores).toEqual({ A: 12_000, B: 11_000, C: 15_000 });
  });

  // Droop: quota floor(95 000 / 6) + 1 = 15 834. A = 3 quotas (2 502 left), B = 1 (14 166), C = 0 (15 000).
  it("Droop: a smaller quota, floor(V / (S + 1)) + 1", () => {
    expect(quota("droop", votes, 5)).toBe(15_834);
    expect(seatsAfter(rounds("droop", votes, 5), 5)).toEqual({ A: 3, B: 1, C: 1 });
  });

  it("seatsAfter counts each party's seats after n rounds", () => {
    const r = rounds("dhondt", votes, 5);
    expect(seatsAfter(r, 0)).toEqual({});
    expect(seatsAfter(r, 3)).toEqual({ A: 2, B: 1 });
    expect(seatsAfter(r, 5)).toEqual({ A: 3, B: 2 });
  });

  it("ends with exactly the simulator's allocation", () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 200; i++) {
      const votes: Record<string, number> = {};
      for (const id of ["a", "b", "c", "d"]) votes[id] = 1000 * (1 + Math.floor(rand() * 60));
      const seats = 3 + Math.floor(rand() * 6);
      for (const m of METHODS)
        expect(seatsAfter(rounds(m, votes, seats), seats)).toEqual(allocate(m, votes, seats).seats);
    }
  });
});

describe("proportional: the exact share of seats", () => {
  it("seats × votes / total", () => {
    expect(proportional({ A: 50, B: 30, C: 20 }, 5)).toEqual({ A: 2.5, B: 1.5, C: 1 });
  });
});

describe("makePuzzle", () => {
  const puzzles = Array.from({ length: 50 }, (_, i) => makePuzzle(mulberry32(i + 1)));

  it("is reproducible from its seed", () => {
    expect(makePuzzle(mulberry32(42))).toEqual(makePuzzle(mulberry32(42)));
  });

  it("four parties, 5–7 seats, round thousands of votes", () => {
    for (const p of puzzles) {
      expect(Object.keys(p.votes)).toHaveLength(4);
      expect(p.seats).toBeGreaterThanOrEqual(5);
      expect(p.seats).toBeLessThanOrEqual(7);
      for (const v of Object.values(p.votes)) {
        expect(v % 1000).toBe(0);
        expect(v).toBeGreaterThanOrEqual(4000);
      }
    }
  });

  it("the two methods always give different results (that's the lesson)", () => {
    for (const p of puzzles)
      expect(seatsAfter(rounds("dhondt", p.votes, p.seats), p.seats)).not.toEqual(
        seatsAfter(rounds("sainte-lague", p.votes, p.seats), p.seats),
      );
  });

  it("every round has a clear winner: the top quotient beats the next by at least 3 %", () => {
    for (const p of puzzles)
      for (const m of ["dhondt", "sainte-lague", "winner-takes-all"] as const)
        for (const r of rounds(m, p.votes, p.seats)) {
          const [first, second] = Object.values(r.scores).sort((a, b) => b - a);
          expect(first! / second!).toBeGreaterThanOrEqual(1.03);
        }
  });

  it("…and with a quota, the top number is ahead by at least 3 % of a quota", () => {
    for (const p of puzzles)
      for (const m of ["hare", "droop"] as const) {
        const q = quota(m, p.votes, p.seats);
        for (const r of rounds(m, p.votes, p.seats)) {
          const [first, second] = Object.values(r.scores).sort((a, b) => b - a);
          expect(first! - second!).toBeGreaterThanOrEqual(0.03 * q);
        }
      }
  });

  it("clearRounds rejects a near tie", () => {
    expect(clearRounds("dhondt", { A: 10_000, B: 9_900 }, 1)).toBe(false);
    expect(clearRounds("hare", { A: 10_100, B: 9_900 }, 1)).toBe(false); // gap 200 < 3 % of 20 000
  });
});
