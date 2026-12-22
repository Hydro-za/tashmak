import { fmtDate, money, todaySA } from './labels';
import { addDays } from './leave';
import { saDay } from './charts';

export type Balance = { customer_id: string; name: string; email: string | null; balance: number; late: number; invoices: { number: string; due: string; owing: number }[]; reminded_at: string | null };

/** Banking details for an email, leaving out what is not filled in. */
export const bankRows = (iv: any): [string, string][] => ([['Bank', iv?.bankName], ['Account holder', iv?.accountHolder], ['Account number', iv?.accountNumber], ['Branch code', iv?.branchCode], ['Account type', iv?.accountType]] as [string, string][]).filter(([, v]) => v && String(v).trim());

/** What a payment reminder says. The same words are shown on screen and sent. Never asks for more than the whole account owes. */
export function buildReminder(a: Balance) {
  const late = Number(a.late), due = Math.min(late, Number(a.balance)), one = a.invoices.length === 1;
  const rows: [string, string][] = a.invoices.map(i => ['Invoice ' + i.number, `${money(i.owing)} · was due ${fmtDate(i.due)}`]);
  if (late - due > 0.005) rows.push(['Payments and credits on your account', money(due - late)]);
  rows.push(['Total to pay now', money(due)]);
  return {
    due, rows, blocked: !!a.reminded_at && saDay(a.reminded_at) > addDays(todaySA(), -7),
    intro: `This is a friendly reminder that the invoice${one ? '' : 's'} below ${one ? 'is' : 'are'} past the due date. Please pay when you can, or reply to let us know when to expect payment.`,
    foot: 'Already paid? Please reply with your proof of payment and we will update your account.',
  };
}
