/**
 * The seat-sharing minigame (juego.html): every method the simulator offers, played one seat at a time.
 * Each seat goes to the party with the highest number; what happens to the winner's number is the rule:
 * - D'Hondt and Sainte-Laguë divide its votes (÷ 1, 2, 3… or ÷ 1, 3, 5…);
 * - largest remainder (Hare, Droop) subtracts a quota, the price of a seat. Seat by seat this gives exactly
 *   the usual "full quotas first, then the largest remainders": every number still ≥ one quota beats every
 *   remainder, and fewer seats than parties are left for the remainders;
 * - winner-takes-all never touches it, so the most voted party wins every seat.
 * Pure logic.
 */
import type { Seats, Votes } from "../engine/methods";

export type GameMethod = "dhondt" | "sainte-lague" | "hare" | "droop" | "winner-takes-all";
type QuotaMethod = "hare" | "droop";
type DivisorMethod = Exclude<GameMethod, QuotaMethod>;

/** In the order they're offered and compared. */
export const GAME_METHODS: GameMethod[] = ["dhondt", "sainte-lague", "hare", "droop", "winner-takes-all"];

export const usesQuota = (m: GameMethod): m is QuotaMethod => m === "hare" || m === "droop";

/** What a party's votes are divided by after winning `won` seats (winner-takes-all: always 1). */
export function divisor(method: DivisorMethod, won: number): number {
  switch (method) {
    case "dhondt":
      return won + 1;
    case "sainte-lague":
      return 2 * won + 1;
    case "winner-takes-all":
      return 1;
  }
}

/** The price of a seat, as in the simulator: Hare V/S, Droop floor(V/(S+1)) + 1. */
export function quota(method: QuotaMethod, votes: Votes, seats: number): number {
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  return method === "hare" ? total / seats : Math.floor(total / (seats + 1)) + 1;
}

/** A party's number after winning `won` seats. */
export function scorer(method: GameMethod, votes: Votes, seats: number): (v: number, won: number) => number {
  if (usesQuota(method)) {
    const q = quota(method, votes, seats);
    return (v, won) => v - won * q;
  }
  return (v, won) => v / divisor(method, won);
}

export interface Round {
  /** Who gets this seat. */
  winner: string;
  /** Every party's number when this seat is decided. */
  scores: Record<string, number>;
  /** The winner was tied with another party (decided by more votes, as the simulator does). */
  tie: boolean;
}

/** The seats in the order they're won: each goes to the highest number (see scorer). */
export function rounds(method: GameMethod, votes: Votes, seats: number): Round[] {
  const score = scorer(method, votes, seats);
  const won: Seats = Object.fromEntries(Object.keys(votes).map((id) => [id, 0]));
  const out: Round[] = [];
  // Numbers are ratios or differences of integers: compare with a relative epsilon so exact ties are
  // detected (remainders can be 0 or negative, hence the abs and the floor of 1).
  const eq = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y), 1);
  for (let s = 0; s < seats; s++) {
    const scores = Object.fromEntries(Object.entries(votes).map(([id, v]) => [id, score(v, won[id]!)])) as Record<
      string,
      number
    >;
    // Same tie-break as the simulator (engine/methods.ts): more votes, then the earlier id.
    const order = Object.keys(votes).sort(
      (a, b) => (eq(scores[a]!, scores[b]!) ? 0 : scores[b]! - scores[a]!) || votes[b]! - votes[a]! || (a < b ? -1 : 1),
    );
    const [winner, second] = order as [string, string | undefined];
    out.push({ winner, scores, tie: second !== undefined && eq(scores[winner]!, scores[second]!) });
    won[winner]! += 1;
  }
  return out;
}

/** Seats per party after the first `n` rounds (parties without seats left out). */
export function seatsAfter(rs: Round[], n: number): Seats {
  const seats: Seats = {};
  for (const r of rs.slice(0, n)) seats[r.winner] = (seats[r.winner] ?? 0) + 1;
  return seats;
}

/** The exact proportional share: seats × votes / total (not whole seats). */
export function proportional(votes: Votes, seats: number): Record<string, number> {
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(votes).map(([id, v]) => [id, (seats * v) / total]));
}

/** Small seeded PRNG, so a puzzle can be replayed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Puzzle {
  seats: number;
  votes: Votes;
}

export const PARTY_IDS = ["cafe", "te", "cacao", "mate"] as const;

/**
 * A province where the lesson shows: D'Hondt and Sainte-Laguë give different seats, and every seat, in
 * every method, has a clear winner, so the player is never asked to split hairs: the top quotient ≥ 3 %
 * above the next, or, for a quota method, the top number ahead by at least 3 % of a quota.
 */
export function makePuzzle(rand: () => number): Puzzle {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const seats = 5 + Math.floor(rand() * 3);
    // One big party, one mid, two small: the shape where D'Hondt's bonus for the big one appears.
    const shares = [0.34 + rand() * 0.2, 0.18 + rand() * 0.12, 0.08 + rand() * 0.1, 0.05 + rand() * 0.08];
    const total = 80 + Math.floor(rand() * 60); // thousands of votes
    const sum = shares.reduce((a, b) => a + b, 0);
    const counts = shares.map((s) => Math.max(4, Math.round((s / sum) * total)) * 1000);
    // Shuffle which party is big, so it isn't always the first.
    const ids: string[] = [...PARTY_IDS];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    }
    const votes: Votes = Object.fromEntries(ids.map((id, i) => [id, counts[i]!]));
    if (new Set(Object.values(votes)).size < 4) continue;

    const d = rounds("dhondt", votes, seats);
    const sl = rounds("sainte-lague", votes, seats);
    if (!GAME_METHODS.every((m) => clearRounds(m, votes, seats))) continue;
    if (JSON.stringify(sorted(seatsAfter(d, seats))) === JSON.stringify(sorted(seatsAfter(sl, seats)))) continue;
    return { seats, votes };
  }
  throw new Error("No puzzle found");
}

/** Every seat of `method` has a clear winner (see makePuzzle). */
export function clearRounds(method: GameMethod, votes: Votes, seats: number): boolean {
  const q = usesQuota(method) ? quota(method, votes, seats) : 0;
  return rounds(method, votes, seats).every((r) => {
    const [first, second] = Object.values(r.scores).sort((a, b) => b - a) as [number, number];
    return usesQuota(method) ? first - second >= 0.03 * q : first / second >= 1.03;
  });
}

function sorted(s: Seats): [string, number][] {
  return Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1));
}
