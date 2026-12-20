import Link from 'next/link';
import { requireMe } from '@/lib/session';
import { createAdminClient } from '@/lib/supabase/admin';
import ProfileForm from '@/components/ProfileForm';
import ThemeToggle from '@/components/ThemeToggle';
import { Top } from '@/components/ui';
import { isMine } from '@/lib/jobs';
import { fmtDate, overdueDays, todaySA } from '@/lib/labels';
export const dynamic = 'force-dynamic';

const PERM_LABEL: Record<string, string> = {
  'jobs.view_all': 'See every job', 'jobs.manage': 'Manage jobs and teams', 'jobs.work_design': 'Do design work', 'jobs.work_production': 'Do production work', 'qc.perform': 'Check quality',
  'customers.view': 'View customers', 'customers.manage': 'Add and edit customers', 'stock.manage': 'Manage stock', 'reports.view': 'View reports', 'sales.manage': 'Quotes, invoices, products and pricing', 'settings.manage': 'Change settings',
  'employees.view': 'View employees', 'employees.manage': 'Manage employees', 'roles.manage': 'Manage roles', 'salary.view': 'View pay', 'salary.manage': 'Manage pay', 'labour.manage': 'Manage labour rates', 'notifications.manage': 'Manage notifications'
};

export default async function Profile() {
  const me = await requireMe(); const { profile, user, sb } = me;
  let email = user.email || '';
  if (profile.role !== 'owner') {
    const { data: recovery, error } = await createAdminClient().from('employee_recovery').select('email').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error('Could not load your recovery email. Please refresh the page or contact the owner.');
    email = recovery?.email || '';
  }
  const initials = (profile.full_name || '?').trim().split(/\s+/).map((w: string) => w[0]).slice(0, 2).join('').toUpperCase();
  let work: { todo: number; waiting: number; dueToday: number; late: number } | null = null;
  if (!me.isOwner) {
    const { data } = await sb.from('jobs').select('status,due_date').is('archived_at', null);
    const mine = (data || []).filter((j: any) => isMine(me.perms, j.status)); const t = todaySA();
    work = { todo: mine.filter((j: any) => j.status !== 'design_review').length, waiting: mine.filter((j: any) => j.status === 'design_review').length, dueToday: mine.filter((j: any) => j.due_date === t).length, late: mine.filter((j: any) => overdueDays(j.due_date, j.status) > 0).length };
  }
  const abilities = me.isOwner ? [] : me.perms.map(p => PERM_LABEL[p]).filter(Boolean);
  return (<div className="page-profile">
    <Top title="Profile" sub="Your account, what you can do here, and how you sign in." />
    <section className="card profile-head">
      <span className="avatar big" aria-hidden="true">{initials}</span>
      <div className="profile-id">
        <h2>{profile.full_name}</h2>
        <div className="muted">{me.roleName}{profile.username ? ` · @${profile.username}` : ''}</div>
        <div className="muted">{email || 'No email on file'}{profile.phone ? ` · ${profile.phone}` : ''}</div>
        <div className="muted">Member since {fmtDate(String(profile.created_at).slice(0, 10))}</div>
      </div>
    </section>
    {work && <section className="card"><h2>My work right now</h2>
      <div className="staffstats">
        <Link href="/my-jobs" className="stat"><div className="k">To do</div><div className="v">{work.todo}</div></Link>
        <div className="stat"><div className="k">Waiting on others</div><div className="v">{work.waiting}</div></div>
        <div className="stat"><div className="k">Due today</div><div className="v">{work.dueToday}</div></div>
        <div className={'stat' + (work.late ? ' bad' : '')}><div className="k">Overdue</div><div className="v">{work.late}</div></div>
      </div></section>}
    <section className="card"><h2>What you can do</h2>
      {me.isOwner ? <p style={{ margin: 0 }}>Owner account: full access to quotes, jobs, invoices, stock, pricing, employees, reports and settings.</p>
        : abilities.length ? <div className="chips wrap" aria-label="Your permissions">{abilities.map(a => <span className="badge" key={a}>{a}</span>)}</div> : <p className="muted" style={{ margin: 0 }}>Your role has no extra permissions. Ask the owner if you need more access.</p>}
    </section>
    <section className="card"><h2>Appearance</h2><div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><ThemeToggle withLabel /><span className="muted">Dark, light, or follow your device. Saved on this device.</span></div></section>
    <ProfileForm initial={{ fullName: profile.full_name || '', email, phone: profile.phone || '' }} />
  </div>);
}
