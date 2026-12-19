/** One line on a customer statement. amount: positive = owed by the customer (invoice), negative = credit (payment, credit note). */
export type StatementTx = { date: string; type: 'Invoice' | 'Credit note' | 'Payment'; ref: string; detail: string; amount: number };
export type StatementLine = StatementTx & { balance: number };
export const AGEING_LABELS = ['Current', '30 days', '60 days', '90 days', '120+ days'] as const;
export type Statement = {
  from: string; to: string; opening: number; lines: StatementLine[]; closing: number;
  debits: number; credits: number;
  ageing: number[]; // same order as AGEING_LABELS; what is still owing by invoice age on the "to" date
  unallocated: number; // credit left over after paying off every invoice (shown as a negative amount)
};

const cents = (n: number) => Math.round(Number(n || 0) * 100);
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

/**
 * Balance-forward statement for the dates from..to (YYYY-MM-DD, both included).
 * Ageing pays the oldest invoices first with every payment and credit up to "to", so the
 * buckets plus the unallocated credit always add up to the closing balance.
 */
export function buildStatement(all: StatementTx[], from: string, to: string): Statement {
  const tx = all.filter(t => t.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || (b.amount > 0 ? 1 : 0) - (a.amount > 0 ? 1 : 0) || a.ref.localeCompare(b.ref));
  let bal = 0, debits = 0, credits = 0;
  const lines: StatementLine[] = [];
  for (const t of tx) {
    const c = cents(t.amount);
    if (t.date < from) { bal += c; continue; }
    bal += c;
    if (c > 0) debits += c; else credits -= c;
    lines.push({ ...t, balance: bal / 100 });
  }
  const opening = bal - lines.reduce((s, l) => s + cents(l.amount), 0);

  let credit = tx.filter(t => t.amount < 0).reduce((s, t) => s - cents(t.amount), 0);
  const ageing = [0, 0, 0, 0, 0];
  for (const t of tx.filter(t => t.amount > 0)) { // oldest first
    const owing = Math.max(0, cents(t.amount) - credit);
    credit = Math.max(0, credit - cents(t.amount));
    if (owing) ageing[Math.min(4, Math.max(0, Math.floor((days(t.date, to) - 1) / 30)))] += owing;
  }
  return {
    from, to, opening: opening / 100, lines, closing: bal / 100, debits: debits / 100, credits: credits / 100,
    ageing: ageing.map(a => a / 100), unallocated: -credit / 100,
  };
}
