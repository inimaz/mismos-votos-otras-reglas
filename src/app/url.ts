/** App state ↔ URL hash, so every scenario is a shareable link. */
import type { Method } from "../engine/methods";
import { CURRENT_SYSTEM, type Scenario } from "../engine/scenario";

export interface AppState {
  election: string;
  scenario: Scenario;
  /** The hero shows the hemicycle unless this says "map". Left out when it's the default. */
  view?: "map";
  /** What the map colours: who wins each province, unless this says "change". Only kept with the map view. */
  mapMode?: "change";
}

export const DEFAULT_STATE: AppState = {
  election: "2023",
  scenario: { ...CURRENT_SYSTEM, grouping: "family" },
};

const METHODS: Method[] = ["dhondt", "sainte-lague", "hare", "droop", "winner-takes-all"];
const oneOf = <T extends string>(v: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

export function encodeState(s: AppState): string {
  const p = new URLSearchParams({
    e: s.election,
    m: s.scenario.method,
    d: s.scenario.districts,
    t: String(s.scenario.threshold.pct),
    ts: s.scenario.threshold.scope,
    g: s.scenario.grouping,
  });
  const seats = s.scenario.seats;
  if (seats) {
    p.set("p", String(seats.provincial));
    p.set("c", String(seats.national));
    p.set("min", String(seats.minimum));
  }
  if (s.view === "map") {
    p.set("v", "map");
    if (s.mapMode === "change") p.set("mm", "change");
  }
  return p.toString();
}

export function decodeState(hash: string): AppState {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const d = DEFAULT_STATE.scenario;
  const t = Number(p.get("t"));
  const election = p.get("e");
  const int = (k: string, lo: number, hi: number) => {
    const v = Number(p.get(k));
    return p.has(k) && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;
  };
  const provincial = int("p", 0, 400),
    national = int("c", 0, 400),
    minimum = int("min", 0, 4);
  const validSplit =
    provincial !== undefined &&
    national !== undefined &&
    minimum !== undefined &&
    provincial !== 1 &&
    provincial + national >= 300 &&
    provincial + national <= 400;
  const extra = validSplit ? { seats: { provincial, national, minimum } } : {};
  const map = p.get("v") === "map";
  const view = map ? { view: "map" as const, ...(p.get("mm") === "change" ? { mapMode: "change" as const } : {}) } : {};
  return {
    election: election && /^\d{4}(-\d{2})?$/.test(election) ? election : DEFAULT_STATE.election,
    scenario: {
      method: oneOf(p.get("m"), METHODS, d.method),
      districts: oneOf(p.get("d"), ["province", "national"] as const, d.districts),
      threshold: {
        pct: p.has("t") && Number.isFinite(t) && t >= 0 && t <= 50 ? t : d.threshold.pct,
        scope: oneOf(p.get("ts"), ["district", "national"] as const, d.threshold.scope),
      },
      grouping: oneOf(p.get("g"), ["as-ran", "family"] as const, d.grouping),
      ...extra,
    },
    ...view,
  };
}
