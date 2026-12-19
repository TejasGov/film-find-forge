import { supabase } from "@/integrations/supabase/client";
import type { Placements, Tier } from "@/lib/tiers";

export type TierListRow = { id: string; franchise: string; placements: Placements };

export async function createTierList(franchise: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_tier_list", { p_franchise: franchise });
  if (error) throw error;
  return data as string;
}

export async function getTierList(id: string): Promise<TierListRow | null> {
  const { data, error } = await supabase.rpc("get_tier_list", { p_id: id });
  if (error) throw error;
  const row = (data as any[])?.[0];
  return row ? { id: row.id, franchise: row.franchise, placements: (row.placements ?? {}) as Placements } : null;
}

/** tier = null puts the title back in the unranked pool. Returns everyone's latest placements. */
export async function moveTierItem(id: string, item: string, tier: Tier | null, order: number): Promise<Placements> {
  const { data, error } = await supabase.rpc("move_tier_item", { p_id: id, p_item: item, p_tier: tier as string, p_order: order });
  if (error) throw error;
  return (data ?? {}) as Placements;
}

// The lists live in the backend; the browser only remembers which links this person opened.
const KEY = "tier-lists";
export type Recent = { id: string; franchise: string };
export const recentLists = (): Recent[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
};
export const rememberList = (r: Recent) =>
  localStorage.setItem(KEY, JSON.stringify([r, ...recentLists().filter((x) => x.id !== r.id)].slice(0, 8)));
