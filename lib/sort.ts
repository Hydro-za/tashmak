/** Sort rows by a column picked in the URL (?sort=key&dir=asc|desc). Empty values always go last; numbers compare as numbers. */
export function sortRows<T>(rows: T[], getters: Record<string, (r: T) => unknown>, sort?: string, dir?: string): T[] {
  const get = sort ? getters[sort] : undefined;
  if (!get) return rows;
  const m = dir === 'desc' ? -1 : 1;
  const empty = (v: unknown) => v == null || v === '';
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (empty(x) || empty(y)) return empty(x) === empty(y) ? 0 : empty(x) ? 1 : -1;
    return m * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true, sensitivity: 'base' }));
  });
}
