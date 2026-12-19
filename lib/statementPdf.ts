import { fmtDate, money } from './labels';
import { AGEING_LABELS, type Statement } from './statement';

const ascii = (v: any) => String(v ?? '').replace(/[–—]/g, '-').replace(/·/g, '|').replace(/[^\x20-\x7E\n]/g, '');

/** Customer statement PDF, in the same look as the quote and invoice PDFs. */
export async function buildStatementPdf(s: Statement, customer: any, business: any, bank: string[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 44, R = W - M, BOTTOM = H - 50;
  const b = business || {}, c = customer || {};
  const ink = [33, 40, 44], muted = [103, 112, 118], line = [205, 212, 216], fill = [242, 245, 246], accent = [4, 118, 123];
  const color = (k: number[]) => doc.setTextColor(k[0], k[1], k[2]);
  const font = (size: number, style = 'normal', k = ink) => { doc.setFont('helvetica', style); doc.setFontSize(size); color(k); };
  const txt = (v: any, x: number, y: number, o?: any) => doc.text(ascii(v), x, y, o);
  const rule = (x1: number, y: number, x2: number, strong = false) => { const k = strong ? accent : line; doc.setDrawColor(k[0], k[1], k[2]); doc.setLineWidth(strong ? 1 : 0.55); doc.line(x1, y, x2, y); };
  const fit = (v: any, width: number) => { const parts = doc.splitTextToSize(ascii(v), width) as string[]; return parts.length > 1 ? parts[0].replace(/.{0,2}$/, '') + '...' : parts[0] || ''; };
  const name = b.name || 'Tashmak Design & Print';
  let y = M;

  // header: logo + business details left, title right (as on invoices)
  let by = 34;
  if (b.logo) {
    try {
      const ratio = (Number(b.logoH) || 187) / Math.max(1, Number(b.logoW) || 640);
      let lw = 200, lh = lw * ratio; if (lh > 80) { lh = 80; lw = lh / ratio; }
      doc.addImage(b.logo, b.logo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', M, by, lw, lh); by += lh + 16;
    } catch { /* a broken logo must not stop the statement */ }
  } else by += 10;
  font(12, 'bold'); txt(name, M, by); by += 15;
  [b.address, [b.phone, b.email].filter(Boolean).join('  |  '), b.website, [b.regNo && 'Reg: ' + b.regNo, b.vatNo && 'VAT No: ' + b.vatNo].filter(Boolean).join('  |  ')]
    .filter(Boolean).forEach((d: string) => (doc.splitTextToSize(ascii(d), 280) as string[]).forEach(p => { font(8.5, 'normal', muted); txt(p, M, by); by += 11; }));
  font(24, 'bold', accent); txt('STATEMENT', R, 58, { align: 'right' });
  font(12); txt(fmtDate(s.to), R, 78, { align: 'right' });
  const hb = Math.max(by, 90) + 8; rule(M, hb, R, true); y = hb + 24;

  // customer (left) and statement details (right)
  const top = y;
  font(7.5, 'bold', accent); txt('STATEMENT FOR', M, y); y += 15;
  (doc.splitTextToSize(ascii(c.company || c.name || 'Customer'), 280) as string[]).forEach(p => { font(11, 'bold'); txt(p, M, y); y += 14; });
  [c.contact_name ? 'Attn: ' + c.contact_name : '', c.address, c.vat_number ? 'VAT no. ' + c.vat_number : '', c.phone || c.cell, c.email].filter(Boolean)
    .forEach((d: string) => (doc.splitTextToSize(ascii(d), 280) as string[]).forEach(p => { font(8.5, 'normal', muted); txt(p, M, y); y += 11; }));
  let dy = top; const lx = R - 200;
  font(7.5, 'bold', accent); txt('STATEMENT DETAILS', lx, dy); dy += 15;
  ([['Period', fmtDate(s.from) + ' - ' + fmtDate(s.to)], ['Opening balance', money(s.opening)], ['Closing balance', money(s.closing)]] as [string, string][]).forEach(([k, v]) => {
    font(8.5, 'normal', muted); txt(k, lx, dy); font(8.5, 'bold'); txt(v, R, dy, { align: 'right' }); dy += 14;
  });
  y = Math.max(y, dy) + 18;

  // transactions
  const X = { date: M + 6, type: M + 66, ref: M + 128, detail: M + 204, debit: 395, credit: 465, bal: R - 6 };
  const head = () => {
    doc.setFillColor(fill[0], fill[1], fill[2]); doc.rect(M, y, R - M, 21, 'F'); font(8, 'bold');
    txt('Date', X.date, y + 14); txt('Type', X.type, y + 14); txt('Reference', X.ref, y + 14); txt('Details', X.detail, y + 14);
    txt('Debit', X.debit, y + 14, { align: 'right' }); txt('Credit', X.credit, y + 14, { align: 'right' }); txt('Balance', X.bal, y + 14, { align: 'right' });
    rule(M, y + 21, R); y += 27;
  };
  const page = (table: boolean) => {
    doc.addPage(); font(8.5, 'bold'); txt(name, M, 40); font(8, 'normal', muted);
    txt('STATEMENT  |  ' + (c.company || c.name || '') + '  |  ' + fmtDate(s.to), R, 40, { align: 'right' }); rule(M, 50, R, true); y = 69; if (table) head();
  };
  font(12, 'bold'); txt('Transactions', M, y); font(8, 'normal', muted); txt('All amounts in South African rand (ZAR).', R, y, { align: 'right' }); y += 9;
  head();
  const row = (cells: { date?: string; type?: string; ref?: string; detail?: string; debit?: string; credit?: string; bal: string }, bold = false) => {
    if (y + 16 > BOTTOM) page(true);
    font(8, bold ? 'bold' : 'normal');
    if (cells.date) txt(cells.date, X.date, y + 4);
    if (cells.type) txt(cells.type, X.type, y + 4);
    if (cells.ref) txt(fit(cells.ref, X.detail - X.ref - 6), X.ref, y + 4);
    if (cells.detail) { font(8, 'normal', muted); txt(fit(cells.detail, X.debit - X.detail - 52), X.detail, y + 4); font(8, bold ? 'bold' : 'normal'); }
    if (cells.debit) txt(cells.debit, X.debit, y + 4, { align: 'right' });
    if (cells.credit) txt(cells.credit, X.credit, y + 4, { align: 'right' });
    font(8, 'bold'); txt(cells.bal, X.bal, y + 4, { align: 'right' });
    rule(M, y + 9, R); y += 16;
  };
  row({ date: fmtDate(s.from), detail: 'Opening balance', bal: money(s.opening) }, true);
  s.lines.forEach(l => row({ date: fmtDate(l.date), type: l.type, ref: l.ref, detail: l.detail, debit: l.amount > 0 ? money(l.amount) : '', credit: l.amount < 0 ? money(-l.amount) : '', bal: money(l.balance) }));
  if (!s.lines.length) { font(8.5, 'normal', muted); if (y + 16 > BOTTOM) page(true); txt('No transactions in this period.', X.detail, y + 4); y += 16; }
  row({ date: fmtDate(s.to), detail: 'Closing balance', debit: money(s.debits), credit: money(s.credits), bal: money(s.closing) }, true);

  // ageing and amount due
  const cols = [...AGEING_LABELS.map((l, i) => [l, s.ageing[i]] as [string, number]), ...(s.unallocated ? [['Unallocated credit', s.unallocated] as [string, number]] : []), [s.closing < 0 ? 'In credit' : 'Amount due', s.closing] as [string, number]];
  if (y + 120 > BOTTOM) page(false);
  y += 20; font(11, 'bold'); txt('Ageing on ' + fmtDate(s.to), M, y); y += 10;
  const cw = (R - M) / cols.length;
  doc.setFillColor(fill[0], fill[1], fill[2]); doc.rect(M, y, R - M, 40, 'F');
  cols.forEach(([l, v], i) => {
    const cx = M + cw * i + cw - 8, last = i === cols.length - 1;
    font(7.5, 'bold', last ? accent : muted); txt(l, cx, y + 14, { align: 'right' });
    font(last ? 10.5 : 9, 'bold'); txt(money(last && v < 0 ? -v : v), cx, y + 31, { align: 'right' });
  });
  y += 58;
  font(7.5, 'normal', muted);
  (doc.splitTextToSize('Ageing is by invoice date. Payments and credits are applied to the oldest invoices first.', R - M) as string[]).forEach(p => { txt(p, M, y); y += 10; });
  y += 8;

  if (bank.length) {
    if (y + 20 + bank.length * 11 > BOTTOM) page(false);
    font(8.8, 'bold'); txt('Banking details', M, y + 10); y += 24;
    bank.forEach(l => { font(8.5); txt(l, M, y); y += 11; });
  }

  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p); rule(M, H - 36, R); font(7.5, 'normal', muted);
    txt([name, [b.phone, b.email].filter(Boolean).join('  |  ')].filter(Boolean).join('  |  '), M, H - 21);
    txt('Page ' + p + ' of ' + n, R, H - 21, { align: 'right' });
  }
  return doc.output('blob');
}
