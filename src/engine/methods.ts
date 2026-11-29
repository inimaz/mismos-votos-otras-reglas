/** Seat-allocation methods for a single district. Pure functions, no I/O. */

export type Votes = Record<string, number>;
export type Seats = Record<string, number>;
export type Method = "dhondt" | "sainte-lague" | "hare" | "droop" | "winner-takes-all";

export interface Allocation {
  seats: Seats;
  /** True when the last seat awarded was tied with the first one left out (resolved by tie-break). */
  lastSeatTie: boolean;
}

/** Deterministic tie-break: more total votes first, then the earlier id. (LOREG would draw lots.) */
function byVotesThenId(votes: Votes) {
  return (a: string, b: string) => (votes[b]! - votes[a]!) || (a < b ? -1 : a > b ? 1 : 0);
}

function assertHasVotes(votes: Votes) {
  if (!Object.values(votes).some((v) => v > 0)) throw new Error("No list has votes");
}

function nonZero(seats: Seats): Seats {
  return Object.fromEntries(Object.entries(seats).filter(([, n]) => n > 0));
}

/** Highest averages: each seat goes to the list with the highest votes / divisor(seats won so far). */
function highestAverages(votes: Votes, seats: number, divisor: (won: number) => number): Allocation {
  if (seats === 0) return { seats: {}, lastSeatTie: false };
  assertHasVotes(votes);
  const tieBreak = byVotesThenId(votes);
  const quotients: { id: string; q: number }[] = [];
  for (const [id, v] of Object.entries(votes)) {
    if (v <= 0) continue;
    for (let won = 0; won < seats; won++) quotients.push({ id, q: v / divisor(won) });
  }
  // Quotients are ratios of integers; compare with a relative epsilon so exact ties are detected.
  const eq = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * Math.max(x, y);
  quotients.sort((a, b) => (eq(a.q, b.q) ? tieBreak(a.id, b.id) : b.q - a.q));
  const won: Seats = {};
  for (const { id } of quotients.slice(0, seats)) won[id] = (won[id] ?? 0) + 1;
  const last = quotients[seats - 1];
  const next = quotients[seats];
  return { seats: won, lastSeatTie: !!(last && next && eq(last.q, next.q)) };
}

/** Largest remainder with a Hare (V/S) or Droop (floor(V/(S+1))+1) quota. */
function largestRemainder(votes: Votes, seats: number, quotaKind: "hare" | "droop"): Allocation {
  if (seats === 0) return { seats: {}, lastSeatTie: false };
  assertHasVotes(votes);
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const quota = quotaKind === "hare" ? total / seats : Math.floor(total / (seats + 1)) + 1;
  const won: Seats = {};
  const remainders: { id: string; r: number }[] = [];
  let given = 0;
  for (const [id, v] of Object.entries(votes)) {
    const n = Math.floor(v / quota);
    won[id] = n;
    given += n;
    remainders.push({ id, r: v - n * quota });
  }
  const tieBreak = byVotesThenId(votes);
  remainders.sort((a, b) => b.r - a.r || tieBreak(a.id, b.id));
  const left = seats - given;
  for (let i = 0; i < left; i++) {
    const { id } = remainders[i % remainders.length]!;
    won[id]! += 1;
  }
  const last = remainders[left - 1];
  const next = remainders[left];
  return { seats: nonZero(won), lastSeatTie: !!(left > 0 && last && next && last.r === next.r) };
}

export function winnerTakesAll(votes: Votes, seats: number): Allocation {
  if (seats === 0) return { seats: {}, lastSeatTie: false };
  assertHasVotes(votes);
  const [first, second] = Object.keys(votes).sort(byVotesThenId(votes));
  return { seats: { [first!]: seats }, lastSeatTie: second !== undefined && votes[first!] === votes[second] };
}

export function allocate(method: Method, votes: Votes, seats: number): Allocation {
  switch (method) {
    case "dhondt":
      return highestAverages(votes, seats, (won) => won + 1);
    case "sainte-lague":
      return highestAverages(votes, seats, (won) => 2 * won + 1);
    case "hare":
    case "droop":
      return largestRemainder(votes, seats, method);
    case "winner-takes-all":
      return winnerTakesAll(votes, seats);
  }
}

/** Keep lists with at least `pct`% of `base` (valid votes, blank included, as in LOREG art. 163). */
export function applyThreshold(votes: Votes, base: number, pct: number): Votes {
  return Object.fromEntries(Object.entries(votes).filter(([, v]) => v * 100 >= pct * base));
}
