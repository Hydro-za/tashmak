import type { SupabaseClient } from '@supabase/supabase-js';

export async function loadQuoteCustomers(sb: SupabaseClient) {
  const { data, error } = await sb.from('customers').select('id,name,company').is('archived_at', null).order('name');
  if (error) throw new Error(`Could not load customers for the quote: ${error.message}`);
  return data || [];
}

export async function loadQuote(sb: SupabaseClient, id: string) {
  const { data: q, error: quoteError } = await sb.from('quotes').select('*, customers(id,name,company,phone,email,address,notes)').eq('id', id).maybeSingle();
  if (quoteError) throw new Error(`Could not load this quote: ${quoteError.message}`);
  if (!q) return null;
  const { data: items, error: itemsError } = await sb.from('quote_items').select('*').eq('quote_id', id).order('position');
  if (itemsError) throw new Error(`Could not load this quote's items: ${itemsError.message}`);
  return { ...q, items: items || [] };
}

/** Whether a quote can be opened in the calculator: drafts and sent quotes always; accepted or
 *  converted ones until one of their invoices is sent (the same rule save_quote enforces). */
export async function quoteEditState(sb: SupabaseClient, q: { id: string; status: string; job_id?: string | null }): Promise<{ editable: boolean; reopen: boolean; reason?: string }> {
  if (['draft', 'sent'].includes(q.status)) return { editable: true, reopen: false };
  if (!['accepted', 'converted'].includes(q.status)) return { editable: false, reopen: false, reason: 'Declined and cancelled quotes cannot be changed. Reopen it as a draft first.' };
  const [{ data: sent, error }, { data: job, error: jobError }] = await Promise.all([
    sb.from('job_invoices').select('invoice_number').eq('quote_id', q.id).eq('status', 'invoice_sent').limit(1),
    q.job_id ? sb.from('jobs').select('status').eq('id', q.job_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (error || jobError) throw new Error('Could not check this quote\'s invoices.');
  if (sent?.length) return { editable: false, reopen: true, reason: `Invoice ${sent[0].invoice_number} for this quote has been sent, so the quote can no longer be changed. Use Duplicate quote to make a changed copy.` };
  if (job && ['job_done', 'cancelled'].includes((job as any).status)) return { editable: false, reopen: true, reason: 'The job for this quote is finished, so the quote can no longer be changed.' };
  return { editable: true, reopen: true };
}
