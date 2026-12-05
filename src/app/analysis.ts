import type { Seats } from "../engine/methods";

/** Absolute majority: more than half the seats. */
export function majorityThreshold(totalSeats: number): number {
  return Math.floor(totalSeats / 2) + 1;
}

export interface Coalition {
  members: string[];
  seats: number;
}

export interface SeatRow {
  id: string;
  seats: number;
  official: number;
  delta: number;
}

export function seatRows(scenario: Seats, official: Seats): SeatRow[] {
  const ids = new Set([...Object.keys(scenario), ...Object.keys(official)]);
  return [...ids]
    .map((id) => {
      const s = scenario[id] ?? 0,
        o = official[id] ?? 0;
      return { id, seats: s, official: o, delta: s - o };
    })
    .sort((a, b) => b.seats - a.seats || b.official - a.official || (a.id < b.id ? -1 : 1));
}

/** The headline: biggest seat gain and biggest seat loss vs the real result (ties → bigger party). */
export function biggestSwings(rows: SeatRow[]): { gainer?: SeatRow; loser?: SeatRow } {
  let gainer: SeatRow | undefined, loser: SeatRow | undefined;
  for (const r of rows) {
    // rows are sorted by seats, so the first of equal swings is the bigger party
    if (r.delta > 0 && (!gainer || r.delta > gainer.delta)) gainer = r;
    if (r.delta < 0 && (!loser || r.delta < loser.delta)) loser = r;
  }
  return { gainer, loser };
}

/**
 * Minimal winning coalitions ranked by ideological range (Leiserson / de Swaan "minimal range"):
 * every member is necessary (drop any one and the majority is lost); sorted by the span between the
 * leftmost and rightmost member on the left–right axis, then fewer parties, then fewer seats.
 * Members listed left to right.
 *
 * The search is exponential in the number of parties. Callers group lists into families first (a
 * dozen or so); as a safety net it stops after `budget` steps and ranks what it found so far.
 */
export function minimalRangeCoalitions(
  seats: Seats,
  quota: number,
  lr: Record<string, number>,
  budget = 200_000,
): (Coalition & { span: number })[] {
  const pos = (id: string) => lr[id] ?? 5;
  // Largest first, so the last member added is always the smallest: minimal ⇔ total − last < quota.
  const parties = Object.entries(seats)
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  const suffix = parties.map((_, i) => parties.slice(i).reduce((a, [, n]) => a + n, 0));
  const out: (Coalition & { span: number })[] = [];
  const pick: number[] = [];
  let steps = 0;
  const walk = (start: number, total: number) => {
    for (let i = start; i < parties.length; i++) {
      if (++steps > budget) return;
      if (total + suffix[i]! < quota) return; // even taking everyone left can't win
      const t = total + parties[i]![1];
      pick.push(i);
      if (t >= quota) {
        if (t - parties[i]![1] < quota) {
          const members = pick
            .map((k) => parties[k]![0])
            .sort((a, b) => pos(a) - pos(b) || seats[b]! - seats[a]! || (a < b ? -1 : 1));
          out.push({ members, seats: t, span: pos(members.at(-1)!) - pos(members[0]!) });
        }
      } else walk(i + 1, t);
      pick.pop();
    }
  };
  walk(0, 0);
  return out.sort(
    (a, b) =>
      a.span - b.span ||
      a.members.length - b.members.length ||
      a.seats - b.seats ||
      (a.members.join() < b.members.join() ? -1 : 1),
  );
}
