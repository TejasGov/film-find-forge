import data from "@/data/franchises.json";

export const TIERS = ["S", "A", "B", "C", "D", "F"] as const;
export type Tier = (typeof TIERS)[number];
export type TierLabels = Record<Tier, string>;
export const STANDARD_LABELS: TierLabels = { S: "S", A: "A", B: "B", C: "C", D: "D", F: "F" };
export const DESCRIPTIVE_LABELS: TierLabels = { S: "Masterpiece", A: "Excellent", B: "Good", C: "Average", D: "Disappointing", F: "Unwatchable" };
export const validTierLabels = (labels: TierLabels) => TIERS.every((tier) => typeof labels[tier] === "string" && labels[tier].trim().length >= 1 && labels[tier].trim().length <= 32);
export const sameTierLabels = (a: TierLabels, b: TierLabels) => TIERS.every((tier) => a[tier] === b[tier]);
export type Placement = { t: Tier; o: number };
/** Where each title sits, keyed by IMDb ID. A title that isn't here is unranked. */
export type Placements = Record<string, Placement>;
export type TierItem = { id: string; title: string; year: number; type: "film" | "series"; group: string; poster: string };
export type Franchise = { id: string; name: string; items: TierItem[] };
export type TypeFilter = "all" | "film" | "series";

export const FRANCHISES = data as Franchise[];
export const franchiseById = (id?: string | null) => FRANCHISES.find((f) => f.id === id);

/** Titles in one tier, left to right. */
export function tierItems(items: TierItem[], placements: Placements, tier: Tier): TierItem[] {
  return items
    .filter((i) => placements[i.id]?.t === tier)
    .sort((a, b) => placements[a.id].o - placements[b.id].o);
}

export const unrankedItems = (items: TierItem[], placements: Placements) => items.filter((i) => !placements[i.id]);

/** Films only, series only, or one sub-group (e.g. MCU); both filters combine. */
export function filterItems(items: TierItem[], type: TypeFilter, group: string | null): TierItem[] {
  return items.filter((i) => (type === "all" || i.type === type) && (!group || i.group === group));
}

/**
 * Position number for a title dropped into a tier: at the end, or just before `beforeId`.
 * Positions are fractions between neighbours, so a move only ever changes the moved title.
 */
export function orderFor(placements: Placements, tier: Tier, beforeId?: string, movingId?: string): number {
  const row = Object.entries(placements)
    .filter(([id, p]) => p.t === tier && id !== movingId)
    .sort((a, b) => a[1].o - b[1].o);
  const idx = beforeId ? row.findIndex(([id]) => id === beforeId) : -1;
  if (idx === -1) return row.length ? row[row.length - 1][1].o + 1 : 0;
  const next = row[idx][1].o;
  return idx === 0 ? next - 1 : (row[idx - 1][1].o + next) / 2;
}
