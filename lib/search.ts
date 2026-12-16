/** PostgREST `or()` filter matching `term` (case-insensitive substring) in any of `cols`; null when the term is empty. */
export function orIlike(term: string, cols: string[], extra: string[] = []): string | null {
  const t = term.trim().replace(/[,()%_*\\"']/g, ' ').replace(/\s+/g, ' ').trim(); // characters that would break the filter grammar or act as wildcards
  if (!t) return null;
  return [...cols.map(c => `${c}.ilike.%${t}%`), ...extra].join(',');
}
