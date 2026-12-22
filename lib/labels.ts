export const JOB_STATUS: Record<string, { label: string; tone: string }> = {
  queued: { label: 'Queued', tone: 'draft' }, design: { label: 'Design', tone: 'sent' }, design_review: { label: 'Design review', tone: 'expired' },
  in_production: { label: 'In production', tone: 'sent' }, qc: { label: 'QC', tone: 'expired' }, rework: { label: 'Rework', tone: 'rejected' },
  completed: { label: 'Production complete', tone: 'accepted' }, job_done: { label: 'Job completed', tone: 'accepted' }, ready_collection: { label: 'Ready for collection', tone: 'accepted' }, ready_delivery: { label: 'Ready for delivery', tone: 'accepted' },
  collected: { label: 'Collected', tone: 'converted' }, delivered: { label: 'Delivered', tone: 'converted' }, ready_invoice: { label: 'Ready for invoice', tone: 'converted' }, cancelled: { label: 'Cancelled', tone: 'rejected' }
};
export const QUOTE_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'draft' }, sent: { label: 'Sent', tone: 'sent' }, accepted: { label: 'Accepted', tone: 'accepted' },
  declined: { label: 'Declined', tone: 'rejected' }, converted: { label: 'Converted to Job', tone: 'converted' }, cancelled: { label: 'Cancelled', tone: 'rejected' }
};
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const FINAL_JOB = ['job_done', 'cancelled'];
export const QUEUE: { key: string; label: string; statuses: string[] }[] = [
  { key: 'waiting', label: 'Waiting', statuses: ['queued'] },
  { key: 'design', label: 'Design', statuses: ['design', 'design_review'] },
  { key: 'production', label: 'Production', statuses: ['in_production', 'rework'] },
  { key: 'qc', label: 'QC', statuses: ['qc'] },
  { key: 'ready', label: 'Ready', statuses: ['completed', 'ready_collection', 'ready_delivery'] }
];
export const money = (v: any) => { const n = Number(v || 0); return (n < 0 ? '-' : '') + 'R' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const sa = (d: any, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', ...o });
export const fmtDate = (d: any) => d ? sa(String(d).length === 10 ? d + 'T12:00:00' : d, { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (d: any) => d ? sa(d, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtTime = (d: any) => d ? sa(d, { hour: '2-digit', minute: '2-digit' }) : '';
export const todaySA = () => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(x => x.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const DEADLINE_DONE = ['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', ...FINAL_JOB];
export function overdueDays(due: string | null, status: string) {
  if (!due || DEADLINE_DONE.includes(status)) return 0;
  const t = todaySA(); if (due >= t) return 0;
  return Math.round((new Date(t + 'T00:00:00Z').getTime() - new Date(due + 'T00:00:00Z').getTime()) / 86400000);
}
const ERR: Record<string, string> = {
  reminder_recent: 'This customer already got a reminder in the last 7 days.',
  quote_link_gone: 'This quote is no longer available. Please ask us for a new link.', quote_link_closed: 'This quote can no longer be answered here. Please contact us.', quote_link_changed: 'This quote was just updated. Reload the page to see the latest version.',
  quote_link_expired: 'This quote has expired. Please ask us for a new one.', quote_link_name: 'Enter your name.', quote_link_note: 'Keep the message under 500 characters.',
  forbidden: 'You do not have permission to do that.', not_authenticated: 'Your session has expired — please sign in again.', quote_locked: 'This quote is accepted and can no longer be edited.',
  version_conflict: 'Someone else changed this just now. Reload and try again.', invalid_transition: 'That step is not available for the job\'s current status — refresh to see the latest.',
  due_date_in_past: 'The due date cannot be in the past.', designer_required: 'Choose a designer when design is required.', production_employee_required: 'Choose at least one production employee.', quote_not_accepted: 'The quote must be accepted first.', note_required: 'A note is required.', reason_required: 'A reason is required.', confirm_required: 'Confirmation is required because production has already started.', handoff_confirmation_required: 'Confirm the job has been handed over before completing it.', invoice_confirmation_required: 'Confirm the invoice has been recorded and sent before completing the job.', completion_confirmation_required: 'Confirm the handoff and that the invoice has been recorded and sent before completing the job.',
  username_taken: 'That username is already in use.', invalid_username: 'Username must be 3–32 characters: letters, numbers, dot, dash or underscore.', password_too_short: 'Password must be at least 8 characters.',
  customer_required: 'Choose a customer.', quote_needs_items: 'Add at least one item.', invalid_quantities: 'Those quantities are not valid.', completed_exceeds_ordered: 'Completed quantity cannot exceed the ordered quantity.',
  invoice_number_required: 'Enter a valid invoice number (up to 80 characters).',
  invoice_total_missing: 'The saved quote does not have an invoice total. Review the quote first.',
  verified_total_required: 'Enter the verified invoice total.',
  owner_only: 'Only the main owner account can do this.', quote_not_found: 'That quote no longer exists.',
  invoice_source_missing: 'This job is missing its linked accepted quote. Check the job before preparing an invoice.',
  invoice_not_found: 'The invoice record could not be found. Refresh and try again.',
  invoice_already_sent: 'This invoice has already been marked as sent.',
  invoice_not_ready: 'This invoice still needs review before it can be marked as sent.',
  invoice_not_sent_for_payment: 'Only an invoice already marked as sent can receive a payment.',
  invalid_payment_amount: 'Enter a payment amount greater than zero.',
  invalid_payment_method: 'Choose a valid payment method.',
  payment_exceeds_invoice_balance: 'That payment is greater than the outstanding invoice balance.',
  invoice_record_not_sent: 'Send the final invoice before completing this job.',
  invoice_source_changed: 'The quote changed after this invoice was made. Press Update invoice, then send it.', invoice_quote_needs_review: 'The saved quote has calculation errors. Fix the quote before making an invoice.',
  customer_or_job_missing: 'This job is missing its customer or job number. Check the job before invoicing.',
  numbering_not_configured: 'Numbering is not set up. Check Settings.',
  job_not_ready_for_invoice: 'This job is not at the right stage for that invoice. A final invoice needs the job collected or delivered first.',
  invalid_invoice_kind: 'Unknown invoice type.',
  invalid_deposit_percent: 'Enter a deposit between 1% and 99%.',
  deposit_after_final: 'A final invoice already exists for this job, so a deposit invoice cannot be added.',
  deposit_exceeds_total: 'The deposit is equal to or more than the quote total, so there is nothing left to invoice.',
  deposit_has_final: 'The final invoice deducts this deposit. Cancel the final invoice first.',
  invoice_email_repeat: 'This invoice was emailed a moment ago. Wait a minute before sending it again.',
  invalid_email: 'Enter a valid email address.',
  quote_invoice_sent: 'An invoice for this quote has already been sent, so the quote can no longer be changed. Use Duplicate quote instead.',
  quote_has_invoice: 'This quote has a deposit invoice. Cancel the invoice first.',
  quote_has_job: 'A job has been started from this quote. Make its invoices on the job.',
  invalid_payment_option: 'Choose Deposit or Full payment.',
  invalid_invoice_number: 'Enter an invoice number of 1 to 30 characters.',
  invoice_number_taken: 'Another invoice already uses that number.',
  due_before_invoice_date: 'The due date cannot be before the invoice date.',
  cancellation_reason_required: 'Enter a reason of at least 3 characters.',
  material_not_found: 'This material no longer exists. Refresh the Products & Pricing page.',
  invalid_material_unit: 'Choose a supported stock unit.',
  invalid_stock_unit: 'Choose a supported stock unit.',
  material_name_exists: 'A material with that name already exists.', stock_item_not_found: 'This stock item no longer exists. Refresh and try again.',
  customer_not_found: 'This customer no longer exists. Refresh and try again.', customer_has_history: 'This customer has quotes or jobs, so it cannot be deleted. Archive it instead.',
  stock_item_on_purchase_order: 'This stock item is on a purchase order, so it cannot be deleted. Remove it from the purchase order first.',
  stock_cannot_be_negative: 'Stock cannot go below zero.', invalid_stock_quantity: 'Enter a valid quantity of zero or more.',
  usage_requires_positive_quantity_and_note: 'Enter a quantity above zero and a reason (at least 3 characters).',
  adjustment_requires_valid_quantity_and_note: 'Enter a valid quantity and a reason (at least 3 characters).',
  job_archived: 'This job is archived.', job_not_found: 'This job could not be found. Reload and try again.', job_not_ready_for_accounting: 'This job is no longer ready for accounting. Refresh and check its status.', accounting_figures_need_review: 'The saved quote figures need review before the accounting entry can be completed.', last_owner: 'At least one active owner is required.', one_designer_only: 'Only one designer can be assigned.', invalid_employee_for_stage: 'That employee cannot be assigned to this stage.'
};
export function friendlyError(e: any): string {
  const msg: string = (e && (e.message || e.error_description || String(e))) || 'Something went wrong';
  const short = /insufficient_stock:.*:available:([\d.]+):requested:([\d.]+)/.exec(msg);
  if (short) return `Not enough stock: ${Number(short[1])} available, ${Number(short[2])} requested.`;
  for (const k of Object.keys(ERR)) if (msg.includes(k)) return ERR[k];
  if (/could not find the function|schema cache/i.test(msg)) return 'This feature needs a database update that has not been applied yet. Please contact the system administrator.';
  if (/duplicate key/i.test(msg)) return 'That already exists.';
  if (/violates check constraint/i.test(msg)) return 'One of the values is not allowed.';
  if (/permission denied|row-level security/i.test(msg)) return 'You do not have permission to do that.';
  if (/fetch failed|network/i.test(msg)) return 'Could not reach the server. Check your connection and try again.';
  return 'Could not complete that action. Refresh and try again. If the problem continues, contact an owner.';
}

/* ---- concise status labels shared by jobs, staff queues and reports ---- */
export type SimpleKey = 'pending' | 'in_progress' | 'awaiting_qc' | 'awaiting_handoff' | 'awaiting_invoice' | 'completed' | 'cancelled';
export const SIMPLE: Record<SimpleKey, { label: string; tone: string }> = {
  pending: { label: 'Pending', tone: 'draft' },
  in_progress: { label: 'In progress', tone: 'sent' },
  awaiting_qc: { label: 'Awaiting quality check', tone: 'expired' },
  awaiting_handoff: { label: 'Awaiting handoff', tone: 'converted' },
  awaiting_invoice: { label: 'Awaiting invoice', tone: 'converted' },
  completed: { label: 'Job completed', tone: 'accepted' },
  cancelled: { label: 'Cancelled', tone: 'rejected' }
};
export function simpleStatus(j: { status: string; design_started_at?: string | null }): SimpleKey {
  const s = j.status;
  if (s === 'cancelled') return 'cancelled';
  if (s === 'job_done') return 'completed';
  if (s === 'queued') return 'pending';
  if (s === 'design') return j.design_started_at ? 'in_progress' : 'pending';
  if (s === 'design_review' || s === 'in_production' || s === 'rework') return 'in_progress';
  if (s === 'qc') return 'awaiting_qc';
  if (['completed', 'ready_collection', 'ready_delivery'].includes(s)) return 'awaiting_handoff';
  if (['collected', 'delivered', 'ready_invoice'].includes(s)) return 'awaiting_invoice';
  return 'in_progress';
}
export const isCompletedJob = (j: { status: string }) => j.status === 'job_done';
export const QC_LABEL: Record<string, { label: string; tone: string }> = { not_checked: { label: 'Not Checked', tone: 'draft' }, passed: { label: 'Passed', tone: 'accepted' }, not_passed: { label: 'Not Passed', tone: 'rejected' } };
/** 'overdue' once past due; 'soon' when due today, tomorrow or the day after. Finished jobs never flag. */
export function dueState(due: string | null, status: string): 'overdue' | 'soon' | null {
  if (!due || DEADLINE_DONE.includes(status)) return null;
  const t = todaySA(); if (due < t) return 'overdue';
  const lim = new Date(t + 'T12:00:00Z'); lim.setUTCDate(lim.getUTCDate() + 2);
  return due <= lim.toISOString().slice(0, 10) ? 'soon' : null;
}

/** Invoice heading: a final invoice with a deposit deducted is a pro forma (owner's rule); otherwise a tax invoice when VAT registered. */
export const invoiceTitle = (business: any, inv: any) =>
  inv?.kind === 'final' && Number(inv?.deducted) > 0 ? 'PRO FORMA INVOICE' : 'INVOICE';

/** Payment terms printed on an invoice: the deposit due date (deposits only) plus the terms saved in Settings → Invoices. */
export const invoiceTerms = (iv: any, inv: any) => [inv?.kind === 'deposit' && inv?.due_date ? 'Payment due by ' + fmtDate(inv.due_date) + '.' : '', String(iv?.paymentTerms || '').trim()].filter(Boolean).join('\n');
/** On a deposit invoice each line says what the deposit is for, e.g. "50% deposit – Business Cards". */
export const depositLines = (inv: any, items: any[]) => inv?.kind !== 'deposit' ? items : items.map(l => l && { ...l, product_name: `${Number(inv.deposit_percent)}% deposit – ${l.product_name || 'Item'}` });
