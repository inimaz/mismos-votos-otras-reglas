/**
 * The seat-sharing minigame (juego.html): D'Hondt, Sainte-Laguë and winner-takes-all played one seat at a
 * time. Pure logic.
 */
import type { Seats, Votes } from "../engine/methods";

export type GameMethod = "dhondt" | "sainte-lague" | "winner-takes-all";

/** In the order they're offered and compared. */
export const GAME_METHODS: GameMethod[] = ["dhondt", "sainte-lague", "winner-takes-all"];

/**
 * What a party's votes are divided by after winning `won` seats. Winner-takes-all never divides: the most
 * voted party keeps the highest number, so it wins every seat.
 */
export function divisor(method: GameMethod, won: number): number {
  switch (method) {
    case "dhondt":
      return won + 1;
    case "sainte-lague":
      return 2 * won + 1;
    case "winner-takes-all":
      return 1;
  }
}

export interface Round {
  /** Who gets this seat. */
  winner: string;
  /** Every party's quotient when this seat is decided. */
  quotients: Record<string, number>;
  /** The winner was tied with another party (decided by more votes, as the simulator does). */
  tie: boolean;
}

/** The seats in the order they're won: each goes to the highest votes / divisor(seats won so far). */
export function rounds(method: GameMethod, votes: Votes, seats: number): Round[] {
  const won: Seats = Object.fromEntries(Object.keys(votes).map((id) => [id, 0]));
  const out: Round[] = [];
  const eq = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * Math.max(x, y);
  for (let s = 0; s < seats; s++) {
    const quotients = Object.fromEntries(
      Object.entries(votes).map(([id, v]) => [id, v / divisor(method, won[id]!)]),
    ) as Record<string, number>;
    // Same tie-break as the simulator (engine/methods.ts): more votes, then the earlier id.
    const order = Object.keys(votes).sort(
      (a, b) =>
        (eq(quotients[a]!, quotients[b]!) ? 0 : quotients[b]! - quotients[a]!) ||
        votes[b]! - votes[a]! ||
        (a < b ? -1 : 1),
    );
    const [winner, second] = order as [string, string | undefined];
    out.push({ winner, quotients, tie: second !== undefined && eq(quotients[winner]!, quotients[second]!) });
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
 * A province where the lesson shows: the two methods give different seats, and every seat has a
 * clear winner (top quotient ≥ 3 % above the next), so the player is never asked to split hairs.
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
    const clear = [...d, ...sl, ...rounds("winner-takes-all", votes, seats)].every((r) => {
      const [first, second] = Object.values(r.quotients).sort((a, b) => b - a);
      return first! / second! >= 1.03;
    });
    if (!clear) continue;
    if (JSON.stringify(sorted(seatsAfter(d, seats))) === JSON.stringify(sorted(seatsAfter(sl, seats)))) continue;
    return { seats, votes };
  }
  throw new Error("No puzzle found");
}

function sorted(s: Seats): [string, number][] {
  return Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1));
}
