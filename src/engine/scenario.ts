/** Run an election under an alternative seat-allocation scenario. */
import { apportion, LOREG } from "./apportion";
import { allocate, applyThreshold, type Method, type Seats, type Votes } from "./methods";

export interface ListResult {
  id: string;
  votes: number;
  seats: number;
}
export interface Province {
  code: number;
  name: string;
  seats: number;
  valid?: number;
  lists: ListResult[];
}
export interface Party {
  name: string;
  siglas: string;
  family: string;
}
export interface Election {
  id: string;
  date: string;
  parties: Record<string, Party>;
  provinces: Province[];
}

export type Grouping = "as-ran" | "family";

export interface Scenario {
  method: Method;
  districts: "province" | "national";
  /** district: % of each district's valid votes · national: % of national valid votes, applied everywhere */
  threshold: { pct: number; scope: "district" | "national" };
  /**
   * as-ran: each official list on its own · family: lists of the same family reported together.
   * Provinces always count the lists as they ran (each list needs the threshold and wins seats on its own,
   * as in the real count) and only then add the seats up by family, so the current system reproduces the
   * official result under either grouping. Family totals drive the national district, the national
   * threshold and the national (compensatory) seats.
   */
  grouping: Grouping;
  /**
   * Size and make-up of the chamber. Omitted = official seats per province, no national seats.
   * provincial: seats elected in provinces (official ones if equal to the official total and minimum 2,
   *             otherwise re-apportioned by population, which must then be given)
   * national: compensatory seats that level the result towards national vote shares (Sainte-Laguë)
   * minimum: seats per province before population counts (shrinks if provincial seats can't cover it)
   */
  seats?: { provincial: number; national: number; minimum: number };
}

export const CURRENT_SYSTEM: Scenario = {
  method: "dhondt",
  districts: "province",
  threshold: { pct: 3, scope: "district" },
  grouping: "as-ran",
};

export interface DistrictResult {
  code: number | "national" | "compensation";
  name: string;
  seatsAvailable: number;
  seats: Seats;
  lastSeatTie: boolean;
}
export interface ScenarioResult {
  districts: DistrictResult[];
  /** All seats per party (district + national). */
  national: Seats;
  /** The national compensatory seats per party (subset of `national`). */
  nationalSeats: Seats;
  totalSeats: number;
}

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

/** Seats per province: official, or re-apportioned from population (keys: province code as string). */
function provinceSeats(election: Election, s: Scenario, population?: Record<string, number>): Record<string, number> {
  const official = Object.fromEntries(election.provinces.map((p) => [String(p.code), p.seats]));
  const officialTotal = election.provinces.reduce((a, p) => a + p.seats, 0);
  if (!s.seats || (s.seats.provincial === officialTotal && s.seats.minimum === LOREG.minimum)) return official;
  if (!population) throw new Error("Changing the number of province seats needs population data for this election");
  const pop = Object.fromEntries(election.provinces.map((p) => [String(p.code), population[String(p.code)]!]));
  const singles = LOREG.singleSeat.filter((k) => k in pop).length;
  const regular = election.provinces.length - singles;
  const minimum = Math.max(0, Math.min(s.seats.minimum, Math.floor((s.seats.provincial - singles) / regular)));
  return apportion(pop, { ...LOREG, total: s.seats.provincial, minimum });
}

/**
 * Levelling seats: share district + top-up seats by Sainte-Laguë among parties over the threshold.
 * A party already above its share (overhang) keeps its district seats and drops out; repeat.
 */
function compensate(votes: Votes, district: Seats, topUps: number): Seats {
  let parties = Object.keys(votes);
  // Parties under the threshold keep their district seats but take no part in the levelling.
  let seats = topUps + parties.reduce((a, k) => a + (district[k] ?? 0), 0);
  for (;;) {
    const share = allocate("sainte-lague", Object.fromEntries(parties.map((k) => [k, votes[k]!])), seats).seats;
    const over = parties.filter((k) => (district[k] ?? 0) > (share[k] ?? 0));
    if (over.length === 0) {
      return Object.fromEntries(
        parties.map((k) => [k, (share[k] ?? 0) - (district[k] ?? 0)]).filter(([, n]) => (n as number) > 0),
      );
    }
    for (const k of over) seats -= district[k]!;
    parties = parties.filter((k) => !over.includes(k));
    if (parties.length === 0 || seats <= 0) return {};
  }
}

export function runScenario(election: Election, s: Scenario, population?: Record<string, number>): ScenarioResult {
  const nationalVotes = votesBy(election, election.provinces, s.grouping);
  const nationalValid = election.provinces.reduce((a, p) => a + validOf(p), 0);
  const passedNational =
    s.threshold.scope === "national"
      ? new Set(Object.keys(applyThreshold(nationalVotes, nationalValid, s.threshold.pct)))
      : null;

  const nationalDistrict = s.districts === "national";
  const topUps = nationalDistrict ? 0 : (s.seats?.national ?? 0);
  const districtInputs = nationalDistrict
    ? [
        {
          code: "national" as const,
          name: "España",
          seats: s.seats ? s.seats.provincial + s.seats.national : election.provinces.reduce((a, p) => a + p.seats, 0),
          votes: nationalVotes,
          valid: nationalValid,
        },
      ]
    : s.seats?.provincial === 0
      ? []
      : (() => {
          const perProvince = provinceSeats(election, s, population);
          return election.provinces.map((p) => ({
            code: p.code,
            name: p.name,
            seats: perProvince[String(p.code)]!,
            votes: votesBy(election, [p], "as-ran"), // per list, see Scenario.grouping
            valid: validOf(p),
          }));
        })();

  const districts: DistrictResult[] = [];
  const national: Seats = {};
  for (const d of districtInputs) {
    // Province votes are keyed by list; the national district is already keyed by grouping.
    const key = (k: string) => (d.code === "national" ? k : keyOf(election, k, s.grouping));
    const eligible = passedNational
      ? Object.fromEntries(Object.entries(d.votes).filter(([k]) => passedNational.has(key(k))))
      : applyThreshold(d.votes, d.valid, s.threshold.pct);
    const a =
      Object.keys(eligible).length > 0 ? allocate(s.method, eligible, d.seats) : { seats: {}, lastSeatTie: false };
    const seats: Seats = {};
    for (const [k, n] of Object.entries(a.seats)) seats[key(k)] = (seats[key(k)] ?? 0) + n;
    districts.push({ code: d.code, name: d.name, seatsAvailable: d.seats, seats, lastSeatTie: a.lastSeatTie });
    addInto(national, seats);
  }

  let nationalSeats: Seats = {};
  if (topUps > 0) {
    const eligible = applyThreshold(nationalVotes, nationalValid, s.threshold.pct);
    nationalSeats = compensate(eligible, national, topUps);
    districts.push({
      code: "compensation",
      name: "Escaños nacionales",
      seatsAvailable: topUps,
      seats: nationalSeats,
      lastSeatTie: false,
    });
    addInto(national, nationalSeats);
  }
  const totalSeats = Object.values(national).reduce((a, b) => a + b, 0);
  return { districts, national, nationalSeats, totalSeats };
}

/** National vote totals per list or family. */
export function nationalVotes(election: Election, grouping: Grouping): Votes {
  return votesBy(election, election.provinces, grouping);
}

/** The real result province by province, in the shape of a scenario result. */
export function officialResult(election: Election, grouping: Grouping): ScenarioResult {
  const districts: DistrictResult[] = election.provinces.map((p) => {
    const seats: Seats = {};
    for (const l of p.lists)
      if (l.seats > 0) {
        const k = keyOf(election, l.id, grouping);
        seats[k] = (seats[k] ?? 0) + l.seats;
      }
    return { code: p.code, name: p.name, seatsAvailable: p.seats, seats, lastSeatTie: false };
  });
  const national = officialSeats(election, grouping);
  const totalSeats = Object.values(national).reduce((a, b) => a + b, 0);
  return { districts, national, nationalSeats: {}, totalSeats };
}

/** Names of the provinces whose seats differ between two results (e.g. a simulation and the official one). */
export function differingProvinces(a: ScenarioResult, b: ScenarioResult): string[] {
  const same = (x: Seats, y: Seats) => Object.keys({ ...x, ...y }).every((k) => (x[k] ?? 0) === (y[k] ?? 0));
  const byCode = new Map(b.districts.map((d) => [d.code, d]));
  return a.districts.filter((d) => !same(d.seats, byCode.get(d.code)?.seats ?? {})).map((d) => d.name);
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
