/** Per-province view of a scenario, for the results map. */
import type { Seats } from "../engine/methods";
import { nationalVotes, officialSeats, type Election, type Grouping, type ScenarioResult } from "../engine/scenario";

export interface ProvinceView {
  code: number;
  /** Seats under the scenario (province seats only; national compensatory seats aren't per province). */
  seats: Seats;
  /** The real seats. */
  official: Seats;
  /** Most seats; a seat tie goes to more votes in the province; a full tie (or no seats) → null. */
  winner: string | null;
  officialWinner: string | null;
  /** Seats that change party: the larger of seats gained and seats lost (they differ when the province's size changes). */
  changed: number;
  /** Seat change per party vs the real result: gains, then losses, each biggest first; ties by votes. Zeros left out. */
  deltas: { id: string; delta: number }[];
  /** The party that gains most seats here (ties → more votes; full tie, or no gains → null). */
  gainer: string | null;
}

function winnerOf(seats: Seats, votes: Record<string, number>): string | null {
  const ranked = Object.entries(seats)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, n, v: votes[id] ?? 0 }))
    .sort((a, b) => b.n - a.n || b.v - a.v);
  const [first, second] = ranked;
  if (!first) return null;
  if (second && second.n === first.n && second.v === first.v) return null;
  return first.id;
}

/** One view per province that elected seats in the scenario, keyed by province code. Empty for a single national district. */
export function provinceViews(
  election: Election,
  result: ScenarioResult,
  grouping: Grouping,
): Map<number, ProvinceView> {
  const byCode = new Map(election.provinces.map((p) => [p.code, p]));
  const out = new Map<number, ProvinceView>();
  for (const d of result.districts) {
    if (typeof d.code !== "number") continue;
    const p = byCode.get(d.code);
    if (!p) continue;
    const one = { ...election, provinces: [p] };
    const official = officialSeats(one, grouping);
    const votes = nationalVotes(one, grouping);
    const deltas = [...new Set([...Object.keys(d.seats), ...Object.keys(official)])]
      .map((id) => ({ id, delta: (d.seats[id] ?? 0) - (official[id] ?? 0) }))
      .filter((x) => x.delta !== 0)
      .sort(
        (a, b) =>
          Number(b.delta > 0) - Number(a.delta > 0) ||
          Math.abs(b.delta) - Math.abs(a.delta) ||
          (votes[b.id] ?? 0) - (votes[a.id] ?? 0) ||
          (a.id < b.id ? -1 : 1),
      );
    const gained = deltas.reduce((a, x) => a + Math.max(0, x.delta), 0);
    const lost = deltas.reduce((a, x) => a + Math.max(0, -x.delta), 0);
    const [g1, g2] = deltas;
    const gainer =
      g1 && g1.delta > 0 && !(g2 && g2.delta === g1.delta && (votes[g2.id] ?? 0) === (votes[g1.id] ?? 0))
        ? g1.id
        : null;
    out.set(d.code, {
      code: d.code,
      seats: d.seats,
      official,
      winner: winnerOf(d.seats, votes),
      officialWinner: winnerOf(official, votes),
      changed: Math.max(gained, lost),
      deltas,
      gainer,
    });
  }
  return out;
}

/** Share (0–1) of the province's real seats that change party, for colour intensity. */
export function changeShare(v: Pick<ProvinceView, "changed" | "official">): number {
  const total = Object.values(v.official).reduce((a, b) => a + b, 0);
  return total === 0 ? 0 : Math.min(1, v.changed / total);
}
