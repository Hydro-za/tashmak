'use client';
import { useEffect, useMemo, useState } from 'react';
import { customerPastPrices } from '@/lib/actions';
import { money, fmtDate } from '@/lib/labels';

type Line = { doc_date: string; number: string; item_code: string; description: string; qty: number; total: number };

/** What the chosen customer was charged per product in Sage, newest invoice first (excl. VAT). */
export default function PastPrices({ customerId }: { customerId: string }) {
  const [lines, setLines] = useState<Line[] | null>(null); const [q, setQ] = useState('');
  useEffect(() => {
    let live = true; setLines(null); setQ('');
    if (customerId) customerPastPrices(customerId).then(r => { if (live) setLines(r.ok ? r.data || [] : []); }).catch(() => live && setLines([]));
    return () => { live = false; };
  }, [customerId]);
  // one row per exact Sage product wording; lines arrive newest first, so the first seen is the last charge
  const rows = useMemo(() => {
    const m = new Map<string, Line & { times: number }>();
    for (const l of lines || []) { const k = l.item_code + '\u0000' + l.description; const e = m.get(k); if (e) e.times++; else m.set(k, { ...l, times: 1 }); }
    const s = q.trim().toLowerCase();
    return [...m.values()].filter(r => !s || (r.item_code + ' ' + r.description).toLowerCase().includes(s));
  }, [lines, q]);
  if (!customerId || !lines?.length) return null;
  return (
    <details className="past-prices" open>
      <summary>Last charged in Sage <span className="muted">· {rows.length} product{rows.length === 1 ? '' : 's'} · excl. VAT</span></summary>
      <div className="field" style={{ margin: '10px 0' }}><input type="search" placeholder="Search products" aria-label="Search past products" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="tblwrap past-prices-list"><table className="tbl"><thead><tr><th>Product</th><th>Last charged</th><th>Invoice</th><th className="r">Qty</th><th className="r">Total</th><th className="r">Each</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.item_code + r.description}>
          <td data-label="Product"><span className="muted">{r.item_code}</span> {r.description}{r.times > 1 && <span className="muted"> · {r.times}×</span>}</td>
          <td data-label="Last charged" style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.doc_date)}</td><td data-label="Invoice" style={{ whiteSpace: 'nowrap' }}>{r.number.replace(/^TMD INVOICE /i, '')}</td>
          <td data-label="Qty" className="r">{Number(r.qty).toLocaleString('en-US')}</td><td data-label="Total" className="r">{money(r.total)}</td><td data-label="Each" className="r">{money(Number(r.total) / Number(r.qty))}</td></tr>)}
        </tbody></table></div>
    </details>
  );
}
