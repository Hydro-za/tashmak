import Link from 'next/link';
import { requireOwner } from '@/lib/session';
import { Top } from '@/components/ui';
import ManualInvoiceForm from '@/components/ManualInvoiceForm';

export const dynamic = 'force-dynamic';

export default async function NewManualInvoicePage() {
  const { sb } = await requireOwner();
  const [{ data: customers, error }, { data: settings, error: settingsError }, { data: pricing, error: pricingError }] = await Promise.all([
    sb.from('customers').select('id,name,company,email').is('archived_at', null).order('name').limit(2000),
    sb.from('system_settings').select('key,value').in('key', ['invoices']),\n    sb.from('pricing_settings').select('data').eq('id', 1).maybeSingle(),
  ]);
  if (error || settingsError || pricingError) throw new Error('Could not load invoice setup. Refresh and try again.');
  const invoices = (settings || []).find((row: any) => row.key === 'invoices')?.value || {};
  const back = <Link href="/invoices" className="btn">← Invoices</Link>;
  return <div className="page-invoices">
    <Top title="New manual invoice" sub="Create an invoice directly for a customer. No quote, job or production workflow is needed.">{back}</Top>
    <ManualInvoiceForm customers={customers || []} defaultVatRate={Number(pricing?.data?.vat?.rate) || 0} defaultVatEnabled={Boolean(pricing?.data?.vat?.enabled)} defaultDueDays={Number(invoices.dueDays) || 7} />
  </div>;
}
