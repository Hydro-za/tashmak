'use server';
import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requirePerm } from '@/lib/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { setQuoteStatus } from '@/lib/actions';
import { friendlyError } from '@/lib/labels';

type R = { ok: boolean; error?: string; data?: string };
const failed = (e: any): R => { console.error('Quote link action failed:', e); return { ok: false, error: friendlyError(e) }; };
/** The customer's secret link for a quote, made the first time. A draft becomes sent, because the customer can now see it. */
export async function getQuoteLink(quoteId: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  const { data: q, error } = await sb.from('quotes').select('id,status,archived_at,quote_links(token)').eq('id', quoteId).maybeSingle();
  if (error) return failed(error);
  if (!q || q.archived_at || ['declined', 'cancelled'].includes(q.status)) return { ok: false, error: 'This quote is closed. Reopen it before sharing it.' };
  let token = ([] as any[]).concat(q.quote_links || [])[0]?.token as string | undefined;
  if (!token) {
    token = randomBytes(24).toString('base64url');
    const { error: e } = await sb.from('quote_links').insert({ quote_id: quoteId, token });
    if (e) return failed(e);
  }
  if (q.status === 'draft') { const r = await setQuoteStatus(quoteId, 'sent'); if (!r.ok) return { ok: false, error: r.error }; }
  revalidatePath('/quotes/' + quoteId); return { ok: true, data: token };
}
export async function removeQuoteLink(quoteId: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  const { error } = await sb.from('quote_links').delete().eq('quote_id', quoteId);
  if (error) return failed(error);
  revalidatePath('/quotes/' + quoteId); return { ok: true };
}
/** Public: the customer's own answer. The database function checks the secret, the version they saw, the status and the expiry date. */
export async function answerQuote(token: string, version: number, answer: 'accepted' | 'declined', name: string, note: string): Promise<R> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(String(token)) || !['accepted', 'declined'].includes(answer) || !Number.isInteger(version)) return { ok: false, error: 'This link is not valid.' };
  const { data, error } = await createAdminClient().rpc('quote_link_answer', { p_token: token, p_version: version, p_status: answer, p_name: String(name || ''), p_note: String(note || '') });
  if (error) return failed(error);
  revalidatePath('/q/' + token); revalidatePath('/quotes/' + data.quote_id); return { ok: true };
}
