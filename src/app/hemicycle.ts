/** Parliament half-ring geometry. Outer radius 1, centre (0,0), SVG coordinates (up = negative y). */

export interface SeatPoint {
  x: number;
  y: number;
}
export interface Layout {
  seats: SeatPoint[];
  seatRadius: number;
  inner: number;
  outer: number;
}

const INNER = 0.4;

export function hemicycleLayout(n: number): Layout {
  // Find the fewest rows whose capacity fits n seats.
  let rows = 1,
    d = 0.6,
    radii = [1],
    caps = [cap(1, 0.6)];
  while (caps.reduce((a, b) => a + b, 0) < n) {
    rows += 1;
    d = (1 - INNER) / (rows - 1);
    radii = Array.from({ length: rows }, (_, i) => INNER + i * d);
    caps = radii.map((r) => cap(r, d));
  }
  // Share seats between rows in proportion to capacity (largest remainder), never over capacity.
  const totalCap = caps.reduce((a, b) => a + b, 0);
  const exact = caps.map((c) => (n * c) / totalCap);
  const counts = exact.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (left === 0) break;
    if (counts[i]! < caps[i]!) {
      counts[i]! += 1;
      left -= 1;
    }
  }
  const pts: { x: number; y: number; angle: number; r: number }[] = [];
  radii.forEach((r, row) => {
    const k = counts[row]!;
    for (let j = 0; j < k; j++) {
      const angle = k === 1 ? Math.PI / 2 : Math.PI - (j * Math.PI) / (k - 1);
      pts.push({ x: r * Math.cos(angle), y: -r * Math.sin(angle), angle, r });
    }
  });
  pts.sort((a, b) => b.angle - a.angle || a.r - b.r);
  return { seats: pts.map(({ x, y }) => ({ x, y })), seatRadius: 0.4 * d, inner: INNER, outer: 1 };
}

/** Seats that fit on an arc of radius r with spacing d. */
function cap(r: number, d: number): number {
  return Math.floor((Math.PI * r) / d) + 1;
}

/** One id per seat, ordered left→right by lr position, then more seats first, then id. */
export function seatOrder(seats: Record<string, number>, lr: Record<string, number>): string[] {
  return Object.entries(seats)
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => (lr[a] ?? 5) - (lr[b] ?? 5) || y - x || (a < b ? -1 : 1))
    .flatMap(([id, n]) => Array<string>(n).fill(id));
}

export interface SeatSlot {
  id: string;
  national: boolean;
}

/** Like seatOrder, but flags each party's national (compensatory) seats, placed last in its block. */
export function seatSlots(
  seats: Record<string, number>,
  nationalSeats: Record<string, number>,
  lr: Record<string, number>,
): SeatSlot[] {
  const seen: Record<string, number> = {};
  const total = Object.values(seats).reduce((a, b) => a + b, 0);
  const nationalTotal = Object.values(nationalSeats).reduce((a, b) => a + b, 0);
  if (nationalTotal >= total) nationalSeats = {}; // all national: nothing to tell apart, draw them solid
  return seatOrder(seats, lr).map((id) => {
    const i = (seen[id] = (seen[id] ?? 0) + 1);
    return { id, national: i > seats[id]! - (nationalSeats[id] ?? 0) };
  });
}

/** Indices of seats to animate: only on deliberate changes, and only when the seats stay in place. */
export function seatsToAnimate(prev: string[] | null, next: string[], animate: boolean): number[] {
  if (!animate || !prev || prev.length !== next.length) return [];
  return next.flatMap((id, i) => (prev[i] !== id ? [i] : []));
}
