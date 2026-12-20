import type { SupabaseClient } from '@supabase/supabase-js';

const byId = (rows: any[] | null) => Object.fromEntries((rows || []).map((r: any) => [r.id, { ...r.data, id: r.id }]));

/**
 * Loads the calculator catalogue and settings in one owner-checked database request.
 * The pricing_catalogue_snapshot RPC keeps the calculator's existing data shape while
 * avoiding a separate HTTP round trip for every catalogue table.
 */
export async function loadCalcConfig(sb: SupabaseClient) {
  const [{ data, error }, staffRes] = await Promise.all([sb.rpc('pricing_catalogue_snapshot'), sb.rpc('labour_staff_rates')]);
  if (error) throw new Error(`Could not load quote pricing data: ${error.message}`);
  // Staff pay rates are optional: without pay access (or on error) the calculator uses labour type rates.
  const staff = Object.fromEntries((Array.isArray(staffRes.data) ? staffRes.data : []).map((s: any) => [s.id, { id: s.id, name: s.name, hourly: s.hourly == null ? null : Number(s.hourly) }]));

  const snapshot = (data || {}) as {
    products?: any[];
    categories?: any[];
    materials?: any[];
    machines?: any[];
    labour?: any[];
    finishing?: any[];
    pricing?: Record<string, any>;
    system?: { key: string; value: any }[];
    stock?: any[];
  };

  const sys = Object.fromEntries((snapshot.system || []).map((r) => [r.key, r.value]));
  const pricing = snapshot.pricing || {};
  const settings = {
    ...pricing,
    business: sys.business || {},
    quotes: sys.quotes || {},
    permissions: { manager: {}, staff: {} },
    defaultRole: 'staff',
  };
  const stock = snapshot.stock || [];
  const stockByMaterial = Object.fromEntries(stock.filter((item) => item.material_id).map((item) => [item.material_id, item]));
  const materials = byId(snapshot.materials || []);

  // The stock ledger is the source of truth: only materials with an active stock row
  // participate in automatic job deductions. Catalogue-only materials remain priceable.
  for (const [materialId, material] of Object.entries(materials) as [string, any][]) {
    const item = stockByMaterial[materialId];
    materials[materialId] = {
      ...material,
      stock: item ? Number(item.quantity || 0) : 0,
      minStock: item ? Number(item.minimum_quantity || 0) : 0,
      stockTracked: !!item,
      ...(item ? { stockUnit: item.unit } : {}),
    };
  }

  const products = snapshot.products || [];
  return {
    settings,
    products: byId(products),
    categories: byId(snapshot.categories || []),
    materials,
    machines: byId(snapshot.machines || []),
    labour: byId(snapshot.labour || []),
    finishing: byId(snapshot.finishing || []),
    staff,
    stockByMaterial,
    productCount: products.length,
  };
}

export const TABLE_FOR_KIND: Record<string, string> = {
  materials: 'materials',
  machines: 'machines',
  labour: 'labour_types',
  finishing: 'finishing_options',
  categories: 'product_categories',
  products: 'products',
};
