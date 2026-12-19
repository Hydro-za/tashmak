import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireOwner } from '@/lib/session';
import { Top } from '@/components/ui';
import ManualInvoiceForm from '@/components/ManualInvoiceForm';

export const dynamic = 'force-dynamic';

export default async function NewManualInvoicePage() {
  const { sb } = await requireOwner();
  const [{ data: customers, error }, { data: settings, error: settingsError }] = await Promise.all([
    sb.from('customers').select('id,name,company,email').is('archived_at', null).order('name').limit(2000),
    sb.from('system_settings').select('key,value').in('key', ['invoices']),
  ]);
  if (error || settingsError) throw new Error('Could not load invoice setup. Refresh and try again.');
  const invoices = (settings || []).find((row: any) => row.key === 'invoices')?.value || {};
  const back = <Link href="/invoices" className="btn">← Invoices</Link>;
  return <div className="page-invoices">
    <Top title="New manual invoice" sub="Create an invoice directly for a customer. No quote, job or production workflow is needed.">{back}</Top>
    <ManualInvoiceForm customers={customers || []} defaultVatRate={15} defaultDueDays={Number(invoices.dueDays) || 7} />
  </div>;
}
