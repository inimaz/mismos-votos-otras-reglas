import type { Seats } from "../engine/methods";

/** Absolute majority: more than half the seats. */
export function majorityThreshold(totalSeats: number): number {
  return Math.floor(totalSeats / 2) + 1;
}

export interface Coalition { members: string[]; seats: number }

/**
 * Minimal winning coalitions: reach `quota`, and dropping any member loses it.
 * Sorted by number of members, then fewest seats. Members listed largest first.
 */
export function minimalWinningCoalitions(seats: Seats, quota: number, maxSize = 4): Coalition[] {
  const parties = Object.entries(seats).filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  const out: Coalition[] = [];
  const pick: number[] = [];
  const walk = (start: number, total: number) => {
    if (total >= quota) {
      const smallest = parties[pick[pick.length - 1]!]![1]; // members are in descending order
      if (total - smallest < quota) out.push({ members: pick.map((i) => parties[i]![0]), seats: total });
      return; // adding more members can never be minimal
    }
    if (pick.length === maxSize) return;
    for (let i = start; i < parties.length; i++) {
      pick.push(i);
      walk(i + 1, total + parties[i]![1]);
      pick.pop();
    }
  };
  walk(0, 0);
  return out.sort((a, b) => a.members.length - b.members.length || a.seats - b.seats);
}

export interface SeatRow { id: string; seats: number; official: number; delta: number }

export function seatRows(scenario: Seats, official: Seats): SeatRow[] {
  const ids = new Set([...Object.keys(scenario), ...Object.keys(official)]);
  return [...ids]
    .map((id) => {
      const s = scenario[id] ?? 0, o = official[id] ?? 0;
      return { id, seats: s, official: o, delta: s - o };
    })
    .sort((a, b) => b.seats - a.seats || b.official - a.official || (a.id < b.id ? -1 : 1));
}

/** The headline: biggest seat gain and biggest seat loss vs the real result (ties → bigger party). */
export function biggestSwings(rows: SeatRow[]): { gainer?: SeatRow; loser?: SeatRow } {
  let gainer: SeatRow | undefined, loser: SeatRow | undefined;
  for (const r of rows) { // rows are sorted by seats, so the first of equal swings is the bigger party
    if (r.delta > 0 && (!gainer || r.delta > gainer.delta)) gainer = r;
    if (r.delta < 0 && (!loser || r.delta < loser.delta)) loser = r;
  }
  return { gainer, loser };
}
