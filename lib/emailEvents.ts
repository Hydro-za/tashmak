/** Job events that can send an email. Each one follows an in-app notification of the same type. */
export type EmailEvent = { type: string; label: string; on: boolean; to: 'staff' | 'managers' | 'qc' };
export const EMAIL_EVENTS: EmailEvent[] = [
  { type: 'assigned', label: 'A job is assigned to someone (sent to that person)', on: true, to: 'staff' },
  { type: 'reassigned', label: 'Someone is taken off a job (sent to that person)', on: true, to: 'staff' },
  { type: 'design_changes', label: 'Design sent back for changes (sent to the designer)', on: true, to: 'staff' },
  { type: 'ready_for_production', label: 'Job ready for production (sent to production staff)', on: true, to: 'staff' },
  { type: 'qc_needed', label: 'Quality check needed (sent to people who do quality checks)', on: true, to: 'qc' },
  { type: 'rework', label: 'Quality check not passed, rework needed (sent to production staff)', on: true, to: 'staff' },
  { type: 'job_update', label: 'Job cancelled or reopened (sent to the people on the job)', on: true, to: 'staff' },
  { type: 'design_complete', label: 'Design finished or waiting for approval (sent to managers)', on: true, to: 'managers' },
  { type: 'production_complete', label: 'Production finished (sent to managers)', on: true, to: 'managers' },
  { type: 'qc_passed', label: 'Quality check passed (sent to managers)', on: true, to: 'managers' },
  { type: 'qc_failed', label: 'Quality check not passed (sent to managers)', on: true, to: 'managers' },
  { type: 'production_started', label: 'Production started (sent to managers)', on: false, to: 'managers' },
  { type: 'new_job', label: 'New job created (sent to managers)', on: false, to: 'managers' },
  { type: 'stock_shortage', label: 'An active job is short of materials (sent to all owners)', on: true, to: 'managers' },
  { type: 'monday_summary', label: 'Monday morning summary (sent to Kuben, about 7am)', on: true, to: 'managers' },
];
export const emailSettingKey = (type: string) => 'email_' + type;
/** Saved setting if there is one, otherwise the default above. */
export function emailEnabled(settings: Record<string, any> | null | undefined, e: EmailEvent) {
  const v = settings?.[emailSettingKey(e.type)];
  return typeof v === 'boolean' ? v : e.on;
}
