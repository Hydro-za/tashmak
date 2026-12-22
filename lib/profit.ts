/** Profit on a job, from what its quote saved: price excl. VAT, production cost and the cost parts. */
export type Profit = { revenue: number; cost: number; profit: number; margin: number; parts: [string, number][] };
const PART: Record<string, string> = { material: 'Material', print: 'Printing', machine: 'Machines', labour: 'Labour', finishing: 'Finishing', wastage: 'Wastage', packaging: 'Packaging', other: 'Other', custom: 'Custom cost', base: 'Base price', design_internal: 'Design (internal)' };
const r2 = (n: number) => Math.round(n * 100) / 100;

export function quoteProfit(totals: any, groups: any[]): Profit | null {
  // older quotes saved no production cost; no figure beats a wrong one
  if (totals?.revenue == null || totals?.productionCost == null) return null;
  const revenue = Number(totals.revenue), cost = Number(totals.productionCost);
  if (!Number.isFinite(revenue) || !Number.isFinite(cost)) return null;
  const sums: Record<string, number> = {};
  for (const g of groups || []) for (const [k, v] of Object.entries(g || {})) if (Number.isFinite(Number(v))) sums[k] = (sums[k] || 0) + Number(v);
  // a design fee the customer pays is income, not one of the cost parts
  const profit = r2(revenue - cost);
  return { revenue: r2(revenue), cost: r2(cost), profit, margin: revenue > 0 ? Math.round(profit / revenue * 1000) / 10 : 0,
    parts: Object.entries(sums).filter(([k, v]) => v > 0.004 && k !== 'design_fee' && k !== 'design_included').sort((a, b) => b[1] - a[1]).map(([k, v]) => [PART[k] || k, r2(v)]) };
}
