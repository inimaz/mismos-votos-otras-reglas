import type { Grouping, Party } from "../engine/scenario";

export interface Family {
  name: string;
  color: string;
  lr: number;
  other?: boolean;
  /** Name in force from each year on, e.g. {"1977": "AP", "1989": "PP"}. */
  era?: Record<string, string>;
}

export function seatLabel(id: string, grouping: Grouping, year: number,
                          families: Record<string, Family>, parties: Record<string, Party>): string {
  if (grouping === "as-ran") return parties[id]?.siglas ?? id;
  const fam = families[id];
  if (!fam) return id;
  if (fam.era) {
    const from = Object.keys(fam.era).map(Number).filter((y) => y <= year).sort((a, b) => b - a)[0];
    if (from !== undefined) return fam.era[String(from)]!;
  }
  return fam.name;
}

export function seatColor(id: string, grouping: Grouping, families: Record<string, Family>,
                          parties: Record<string, Party>): string {
  const famId = grouping === "as-ran" ? parties[id]?.family : id;
  return (famId && families[famId]?.color) || "#9E9E9E";
}

export function seatLr(id: string, grouping: Grouping, families: Record<string, Family>,
                       parties: Record<string, Party>): number {
  const famId = grouping === "as-ran" ? parties[id]?.family : id;
  return (famId ? families[famId]?.lr : undefined) ?? 5;
}
