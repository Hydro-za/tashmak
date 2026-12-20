import { requirePerm } from '@/lib/session';
import { loadCalcConfig } from '@/lib/catalogue';
import { loadQuoteCustomers } from '@/lib/quotes';
import QuoteBuilder from '@/components/QuoteBuilder';
import LoadDemo from '@/components/LoadDemo';
import { Top } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function NewManualInvoicePage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ customer?: string }> }) {
  const searchParams = await searchParamsPromise;
  const { sb, user, profile } = await requirePerm('sales.manage');
  const [cfg, customers] = await Promise.all([loadCalcConfig(sb), loadQuoteCustomers(sb)]);
  return <div className="page-invoices">
    <Top title="New invoice" sub="Choose a customer, add catalogue products and set print options in the calculator." />
    {!cfg.productCount ? <div className="card"><h2>No products yet</h2><p>The calculator needs active products to price. Load the starter catalogue, or add products under Products & Pricing.</p><LoadDemo /></div>
      : <><p className="muted">This creates an invoice directly. No quote or job is needed. Product prices use the calculator’s current pricing rules.</p>
        <QuoteBuilder init={{ ...cfg, userId: user.id, userName: profile.full_name, mode: 'new', start: 'editor' }} customers={customers} customerId={searchParams.customer || ''} backHref="/invoices" saveAs="invoice" /></>}
  </div>;
}
