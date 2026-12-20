import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { loadCalcConfig } from '@/lib/catalogue';
import { loadQuote, loadQuoteCustomers, quoteEditState } from '@/lib/quotes';
import QuoteBuilder from '@/components/QuoteBuilder';
import { Top } from '@/components/ui';

export const dynamic = 'force-dynamic';
export default async function Page({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const { sb, user, profile } = await requirePerm('sales.manage');
  const q = await loadQuote(sb, params.id); if (!q) notFound();
  const isEdit = 'edit' === 'edit';
  const st = await quoteEditState(sb, q);
  if (isEdit && !st.editable) return <><Top title={'Quote ' + q.number} /><div className="alert warn">{st.reason} <Link href={'/quotes/' + q.id}>Back to quote</Link></div></>;
  const [cfg, customers] = await Promise.all([loadCalcConfig(sb), loadQuoteCustomers(sb)]);
  const quote = { ...q, customerName: q.customers?.name };
  return (<>
    <Top title={isEdit ? 'Edit ' + q.number : 'Duplicate ' + q.number} sub={isEdit ? undefined : 'A new quote is created. Prices are recalculated with current pricing — review everything before saving.'} />
    {isEdit && st.reopen && <div className="alert warn"><b>This quote is {q.status === 'converted' ? 'already a job' : 'accepted'}.</b> Saving changes the quote and any invoice that has not been sent yet (press Update invoice on it; it keeps its number).{q.job_id ? ' The job\'s production items are not changed. Update the job yourself if quantities or specs changed.' : ''}</div>}
    <QuoteBuilder init={{ ...cfg, userId: user.id, userName: profile.full_name, mode: isEdit ? 'edit' : 'dup', start: 'editor', quote }} customers={customers} customerId={q.customer_id} backHref={'/quotes/' + q.id} />
  </>);
}
