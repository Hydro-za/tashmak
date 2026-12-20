'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveCustomer } from '@/lib/actions';
import { toast } from './ToastHost';
const str = (x: any) => (x === null || x === undefined ? '' : String(x));
export default function CustomerForm({ c }: { c?: any }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: str(c?.name), company: str(c?.company), contact_name: str(c?.contact_name), phone: str(c?.phone), cell: str(c?.cell), email: str(c?.email),
    vat_number: str(c?.vat_number), address: str(c?.address), delivery_address: str(c?.delivery_address), notes: str(c?.notes),
    opening_balance: str(c?.opening_balance), opening_balance_date: str(c?.opening_balance_date), credit_limit: str(c?.credit_limit),
    sales_rep: str(c?.sales_rep), statement_by: str(c?.statement_by), vat_type: str(c?.vat_type)
  });
  const [einv, setEinv] = useState<boolean>(c?.accepts_einvoices ?? true);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const lock = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (lock.current) return; lock.current = true; setBusy(true); setErr('');
    const r = await saveCustomer({ id: c?.id, ...v, accepts_einvoices: einv }).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any));
    lock.current = false; setBusy(false);
    if (r.ok) { toast('Customer saved'); router.push('/customers/' + r.data.id); router.refresh(); } else setErr(r.error || 'Could not save');
  }
  type K = keyof typeof v;
  const f = (k: K, label: string, type = 'text', extra: any = {}) => <div className="field"><label htmlFor={'cf-' + k}>{label}</label><input id={'cf-' + k} type={type} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} {...extra} /></div>;
  const ta = (k: K, label: string, placeholder?: string) => <div className="field"><label htmlFor={'cf-' + k}>{label}</label><textarea id={'cf-' + k} rows={4} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} placeholder={placeholder} /></div>;
  return (
    <form onSubmit={submit} className="card customer-form">
      <h2>Customer</h2>
      <div className="grid g2">{f('name', 'Name *')}{f('company', 'Company')}{f('contact_name', 'Contact person')}{f('vat_number', 'VAT number')}</div>
      <h2 style={{ marginTop: 20 }}>Contact</h2>
      <div className="grid g2">{f('phone', 'Telephone', 'tel')}{f('cell', 'Cell / WhatsApp', 'tel')}{f('email', 'Email', 'email')}</div>
      <h2 style={{ marginTop: 20 }}>Addresses</h2>
      <div className="grid g2">{ta('address', 'Postal / billing address (on invoices)')}{ta('delivery_address', 'Delivery address')}</div>
      <h2 style={{ marginTop: 20 }}>Accounts</h2>
      <div className="grid g2">
        {f('opening_balance', 'Opening balance (R)', 'text', { inputMode: 'decimal', placeholder: '0.00' })}{f('opening_balance_date', 'Opening balance date', 'date')}
        {f('credit_limit', 'Credit limit (R)', 'text', { inputMode: 'decimal', placeholder: 'None' })}{f('sales_rep', 'Sales rep')}
        <div className="field"><label htmlFor="cf-statement_by">Statements</label><select id="cf-statement_by" value={v.statement_by} onChange={e => setV({ ...v, statement_by: e.target.value })}><option value="">Not set</option><option value="Email">Email</option><option value="Print">Print</option><option value="None">None</option></select></div>
        <div className="field"><label htmlFor="cf-vat_type">VAT type</label><select id="cf-vat_type" value={v.vat_type} onChange={e => setV({ ...v, vat_type: e.target.value })}><option value="">No default</option><option value="Standard Rate">Standard rate</option><option value="Zero Rate">Zero rate</option><option value="Exempt">Exempt</option></select></div>
      </div>
      <label className="chk" style={{ marginTop: 12 }}><input type="checkbox" checked={einv} onChange={e => setEinv(e.target.checked)} /> Accepts electronic invoices</label>
      <div style={{ marginTop: 20 }}>{ta('notes', 'Customer notes (shown when creating quotes & jobs)', 'e.g. Prefers WhatsApp communication')}</div>
      {err && <div className="alert bad" style={{ marginTop: 12 }}>{err}</div>}
      <button className="btn primary save-sticky" style={{ marginTop: 16 }} disabled={busy || !v.name.trim()}>{busy ? 'Saving…' : 'Save customer'}</button>
    </form>
  );
}
