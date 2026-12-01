/** Seats per province from population (LOREG art. 162), with adjustable total and minimum. */

export interface ApportionRule {
  /** Total seats in the chamber. */
  total: number;
  /** Seats every (non single-seat) province gets before population is counted. */
  minimum: number;
  /** Districts with exactly one seat, left out of the population quota (Ceuta, Melilla). */
  singleSeat: string[];
}

export const LOREG: ApportionRule = { total: 350, minimum: 2, singleSeat: ["51", "52"] };

/**
 * Minimum seats first, single-seat districts get 1, the rest by largest remainder on
 * population: quota = population of the other provinces / seats left (art. 162.3).
 */
export function apportion(population: Record<string, number>, rule: ApportionRule): Record<string, number> {
  const single = new Set(rule.singleSeat.filter((k) => k in population));
  const provinces = Object.keys(population).filter((k) => !single.has(k));
  const left = rule.total - provinces.length * rule.minimum - single.size;
  if (left < 0) throw new Error(`Minimums need ${rule.total - left} seats but the chamber has ${rule.total}`);

  const seats: Record<string, number> = {};
  for (const k of rule.singleSeat) if (k in population) seats[k] = 1;
  const totalPop = provinces.reduce((a, k) => a + population[k]!, 0);
  const shares = provinces.map((k) => {
    const exact = left === 0 ? 0 : (population[k]! * left) / totalPop;
    return { k, floor: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let remaining = left - shares.reduce((a, s) => a + s.floor, 0);
  // Largest remainder; ties → larger population, then code.
  const order = [...shares].sort(
    (a, b) => b.rest - a.rest || population[b.k]! - population[a.k]! || (a.k < b.k ? -1 : 1),
  );
  const extra = new Set(order.slice(0, remaining).map((s) => s.k));
  remaining = 0;
  for (const s of shares) seats[s.k] = rule.minimum + s.floor + (extra.has(s.k) ? 1 : 0);
  return seats;
}
