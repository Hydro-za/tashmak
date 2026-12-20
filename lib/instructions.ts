/** Job instructions are one text column; the start-job form writes labelled sections so each person sees their part. */
const H = { reference: 'DESIGN REFERENCE / CUSTOMER MESSAGE TO FIND:', chat: 'CUSTOMER WHATSAPP MESSAGE:', designer: 'MESSAGE FOR DESIGNER:', job: 'JOB INSTRUCTIONS:' } as const;
export type JobInstructions = { reference?: string; chat?: string; designer?: string; job?: string };
/** Room for a pasted customer chat plus the other sections. */
export const INSTRUCTIONS_MAX = 6000;

export function buildInstructions(p: JobInstructions): string {
  return (Object.keys(H) as (keyof typeof H)[]).filter(k => p[k]?.trim()).map(k => H[k] + '\n' + p[k]!.trim()).join('\n\n');
}

export function parseInstructions(text?: string | null): JobInstructions {
  if (!text) return {};
  const keys = Object.keys(H) as (keyof typeof H)[];
  if (!keys.some(k => text.includes(H[k]))) return { job: text.trim() }; // older jobs: plain text
  const out: JobInstructions = {};
  const at = keys.map(k => ({ k, i: text.indexOf(H[k]) })).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
  at.forEach((x, n) => { const v = text.slice(x.i + H[x.k].length, n + 1 < at.length ? at[n + 1].i : undefined).trim().replace(/\\n/g, '\n'); if (v) out[x.k] = v; });
  return out;
}

/** Designer notes for production are saved as job notes with this prefix. */
export const DESIGNER_NOTE_PREFIX = 'Note from designer: ';
