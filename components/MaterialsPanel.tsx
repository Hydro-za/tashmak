import Link from 'next/link';
import type { MaterialNeed, StockLevel } from '@/lib/stockLink';

/** Materials a job or quote will use, compared with stock when the viewer is allowed to see stock levels. */
export default function MaterialsPanel({ needs, levels, deducted = false, showStockLink = false, staff = false, title = 'Materials' }: { needs: MaterialNeed[]; levels?: Record<string, StockLevel>; deducted?: boolean; showStockLink?: boolean; staff?: boolean; title?: string }) {
  if (!needs.length) return null;
  const known = !!levels && Object.keys(levels).length > 0;
  const short = known && !deducted ? needs.filter(n => levels![n.materialId] && levels![n.materialId].quantity < n.quantity) : [];
  return <section className="card">
    <h2>{title}</h2>
    {short.length > 0 && <div className="alert bad" role="alert"><b>Not enough stock:</b> {short.map(n => `${n.name} (need ${n.quantity} ${n.unit}, have ${levels![n.materialId].quantity})`).join('; ')}. Production cannot be completed until stock is received.{showStockLink && <> <Link href="/stock">Open stock</Link></>}</div>}
    <div className="tblwrap"><table className="tbl"><thead><tr><th>Material</th><th className="r">Needed</th>{known && <th className="r">{deducted ? 'Stock now' : 'In stock'}</th>}</tr></thead><tbody>
      {needs.map(n => { const l = levels?.[n.materialId]; return <tr key={n.materialId}>
        <td data-label="Material"><b>{n.name}</b></td><td className="r" data-label="Needed">{n.quantity} {n.unit}</td>
        {known && <td className="r" data-label={deducted ? 'Stock now' : 'In stock'}>{l ? `${l.quantity} ${l.unit}` : <span className="muted">not tracked</span>}</td>}
      </tr>; })}
    </tbody></table></div>
    {!staff && <p className="muted" style={{ marginBottom: 0 }}>{deducted ? 'These materials were deducted from stock when production was completed.' : 'Stock is deducted automatically once, when production is marked complete.'}</p>}
  </section>;
}
