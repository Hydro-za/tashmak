import type { SupabaseClient } from '@supabase/supabase-js';

export type MaterialNeed = { materialId: string; name: string; quantity: number; unit: string };
export type StockLevel = { quantity: number; minimum: number; unit: string };

/** Total of each material a set of job/quote items will use (from the usage saved by the calculator). */
export function materialNeeds(usageLists: any[][]): MaterialNeed[] {
  const map = new Map<string, MaterialNeed>();
  for (const list of usageLists) for (const u of Array.isArray(list) ? list : []) {
    const q = Number(u?.quantity); if (!u?.materialId || !(q > 0)) continue;
    const cur = map.get(u.materialId);
    if (cur) cur.quantity += q; else map.set(u.materialId, { materialId: u.materialId, name: u.materialName || u.materialId, quantity: q, unit: u.unit || '' });
  }
  return [...map.values()].map(n => ({ ...n, quantity: Math.round(n.quantity * 1000) / 1000 }));
}

/** Current stock per material (owner only; empty for everyone else or on error — callers then just skip the comparison). */
export async function stockLevels(sb: SupabaseClient): Promise<Record<string, StockLevel>> {
  const { data, error } = await sb.rpc('stock_calculator_items');
  if (error || !Array.isArray(data)) return {};
  return Object.fromEntries(data.map((r: any) => [r.material_id, { quantity: Number(r.quantity), minimum: Number(r.minimum_quantity), unit: r.unit }]));
}
