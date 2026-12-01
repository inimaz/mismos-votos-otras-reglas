/** The chamber controls: total deputies and how many come from provinces vs national compensatory seats. */
import type { Scenario } from "../engine/scenario";

export type Seats = NonNullable<Scenario["seats"]>;

export const OFFICIAL: Seats = { provincial: 350, national: 0, minimum: 2 };
export const MAX_TOTAL = 400; // Constitution, art. 68
export const MIN_TOTAL = 300;

export function seatsOf(seats: Seats | undefined): Seats {
  return seats ?? OFFICIAL;
}

/** The official chamber is represented as `undefined`. */
export function normalizeSeats(s: Seats): Seats | undefined {
  return s.provincial === OFFICIAL.provincial && s.national === 0 && s.minimum === OFFICIAL.minimum ? undefined : s;
}

/** Total slider: keep the national seats (capped), resize the province part. */
export function withTotal(s: Seats, total: number): Seats {
  const national = Math.min(s.national, total);
  return snap({ ...s, provincial: total - national, national });
}

/** Divider: move seats between province and national parts; the total stays. */
export function withSplit(s: Seats, provincial: number): Seats {
  const total = s.provincial + s.national;
  return snap({ ...s, provincial, national: total - provincial });
}

/** One province seat can't be shared out (Ceuta and Melilla alone need 2): treat it as 0. */
function snap(s: Seats): Seats {
  return s.provincial === 1 ? { ...s, provincial: 0, national: s.national + 1 } : s;
}

/**
 * Without verified population the provinces keep their official 350 seats; national seats are
 * added on top (total capped at 400). All-national needs no population.
 */
export function effectiveSeats(seats: Seats | undefined, hasPopulation: boolean): Seats | undefined {
  if (!seats || hasPopulation || seats.provincial === 0) return seats;
  return {
    provincial: OFFICIAL.provincial,
    national: Math.min(seats.national, MAX_TOTAL - OFFICIAL.provincial),
    minimum: OFFICIAL.minimum,
  };
}
