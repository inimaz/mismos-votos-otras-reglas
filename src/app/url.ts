/** App state ↔ URL hash, so every scenario is a shareable link. */
import type { Method } from "../engine/methods";
import { CURRENT_SYSTEM, type Scenario } from "../engine/scenario";

export interface AppState { election: string; scenario: Scenario }

export const DEFAULT_STATE: AppState = {
  election: "2023",
  scenario: { ...CURRENT_SYSTEM, grouping: "family" },
};

const METHODS: Method[] = ["dhondt", "sainte-lague", "hare", "droop", "winner-takes-all"];
const oneOf = <T extends string>(v: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

export function encodeState(s: AppState): string {
  const p = new URLSearchParams({
    e: s.election, m: s.scenario.method, d: s.scenario.districts,
    t: String(s.scenario.threshold.pct), ts: s.scenario.threshold.scope, g: s.scenario.grouping,
  });
  return p.toString();
}

export function decodeState(hash: string): AppState {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const d = DEFAULT_STATE.scenario;
  const t = Number(p.get("t"));
  const election = p.get("e");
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
    },
  };
}
