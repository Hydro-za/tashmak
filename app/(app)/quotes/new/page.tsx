import { requireOwner } from '@/lib/session';
import { loadCalcConfig } from '@/lib/catalogue';
import { loadQuoteCustomers } from '@/lib/quotes';
import QuoteBuilder from '@/components/QuoteBuilder';
import LoadDemo from '@/components/LoadDemo';
import { Top } from '@/components/ui';

export const dynamic = 'force-dynamic';
export default async function NewQuote({ searchParams: searchParamsPromise }: { searchParams: Promise<{ customer?: string }> }) {
  const searchParams = await searchParamsPromise;
  const { sb, user, profile } = await requireOwner();
  const cfg = await loadCalcConfig(sb);
  const customers = await loadQuoteCustomers(sb);
  return (<>
    <Top title="New quote" sub="Choose the customer, add products, then save the quote" />
    {!cfg.productCount ? <div className="card"><h2>No products yet</h2><p>The calculator needs products to price. Load the demo defaults to try it out, or add your own under Products & Pricing.</p><LoadDemo /></div>
      : <QuoteBuilder init={{ ...cfg, userId: user.id, userName: profile.full_name, mode: 'new', start: 'editor' }} customers={customers} customerId={searchParams.customer || ''} backHref="/quotes" />}
  </>);
}
