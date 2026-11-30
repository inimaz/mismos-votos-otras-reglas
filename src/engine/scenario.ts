/** Run an election under an alternative seat-allocation scenario. */
import { allocate, applyThreshold, type Method, type Seats, type Votes } from "./methods";

export interface ListResult { id: string; votes: number; seats: number }
export interface Province { code: number; name: string; seats: number; valid?: number; lists: ListResult[] }
export interface Party { name: string; siglas: string; family: string }
export interface Election { id: string; date: string; parties: Record<string, Party>; provinces: Province[] }

export type Grouping = "as-ran" | "family";

export interface Scenario {
  method: Method;
  districts: "province" | "national";
  /** district: % of each district's valid votes · national: % of national valid votes, applied everywhere */
  threshold: { pct: number; scope: "district" | "national" };
  /** as-ran: each official list on its own · family: lists of the same family pooled per district */
  grouping: Grouping;
}

export const CURRENT_SYSTEM: Scenario = {
  method: "dhondt",
  districts: "province",
  threshold: { pct: 3, scope: "district" },
  grouping: "as-ran",
};

export interface DistrictResult { code: number | "national"; name: string; seats: Seats; lastSeatTie: boolean }
export interface ScenarioResult { districts: DistrictResult[]; national: Seats; totalSeats: number }

function keyOf(election: Election, listId: string, grouping: Grouping): string {
  return grouping === "family" ? election.parties[listId]!.family : listId;
}

function validOf(p: Province): number {
  return p.valid ?? p.lists.reduce((a, l) => a + l.votes, 0);
}

function votesBy(election: Election, provinces: Province[], grouping: Grouping): Votes {
  const out: Votes = {};
  for (const p of provinces)
    for (const l of p.lists) {
      const k = keyOf(election, l.id, grouping);
      out[k] = (out[k] ?? 0) + l.votes;
    }
  return out;
}

function addInto(total: Seats, seats: Seats) {
  for (const [k, n] of Object.entries(seats)) total[k] = (total[k] ?? 0) + n;
}

export function runScenario(election: Election, s: Scenario): ScenarioResult {
  const nationalVotes = votesBy(election, election.provinces, s.grouping);
  const nationalValid = election.provinces.reduce((a, p) => a + validOf(p), 0);
  const passedNational = s.threshold.scope === "national"
    ? new Set(Object.keys(applyThreshold(nationalVotes, nationalValid, s.threshold.pct)))
    : null;

  const districtInputs = s.districts === "national"
    ? [{ code: "national" as const, name: "España", seats: election.provinces.reduce((a, p) => a + p.seats, 0),
         votes: nationalVotes, valid: nationalValid }]
    : election.provinces.map((p) => ({ code: p.code, name: p.name, seats: p.seats,
         votes: votesBy(election, [p], s.grouping), valid: validOf(p) }));

  const districts: DistrictResult[] = [];
  const national: Seats = {};
  for (const d of districtInputs) {
    const eligible = passedNational
      ? Object.fromEntries(Object.entries(d.votes).filter(([k]) => passedNational.has(k)))
      : applyThreshold(d.votes, d.valid, s.threshold.pct);
    const a = Object.keys(eligible).length > 0 ? allocate(s.method, eligible, d.seats) : { seats: {}, lastSeatTie: false };
    districts.push({ code: d.code, name: d.name, seats: a.seats, lastSeatTie: a.lastSeatTie });
    addInto(national, a.seats);
  }
  const totalSeats = Object.values(national).reduce((a, b) => a + b, 0);
  return { districts, national, totalSeats };
}

/** National vote totals per list or family. */
export function nationalVotes(election: Election, grouping: Grouping): Votes {
  return votesBy(election, election.provinces, grouping);
}

/** The real result, keyed the same way as a scenario result. */
export function officialSeats(election: Election, grouping: Grouping): Seats {
  const out: Seats = {};
  for (const p of election.provinces)
    for (const l of p.lists)
      if (l.seats > 0) {
        const k = keyOf(election, l.id, grouping);
        out[k] = (out[k] ?? 0) + l.seats;
      }
  return out;
}

/** Gallagher least-squares index, in percentage points: sqrt(½ Σ (vote% − seat%)²). */
export function gallagher(votes: Votes, seats: Seats): number {
  const totalV = Object.values(votes).reduce((a, b) => a + b, 0);
  const totalS = Object.values(seats).reduce((a, b) => a + b, 0);
  const keys = new Set([...Object.keys(votes), ...Object.keys(seats)]);
  let sum = 0;
  for (const k of keys) {
    const d = (100 * (votes[k] ?? 0)) / totalV - (100 * (seats[k] ?? 0)) / totalS;
    sum += d * d;
  }
  return Math.sqrt(sum / 2);
}
