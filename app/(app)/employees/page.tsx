import Link from 'next/link';
import ClickableTableRow from '@/components/ClickableTableRow';
import { requireOwner } from '@/lib/session';
import { Top, Empty } from '@/components/ui';
import RoleManager from '@/components/RoleManager';
import OwnerManager from '@/components/OwnerManager';
import PayRates from '@/components/PayRates';
import { LeaveTab, MachinesTab, ScorecardTab } from '@/components/EmployeeTabs';
export const dynamic = 'force-dynamic';
export default async function Employees({ searchParams: searchParamsPromise }: { searchParams: Promise<{ tab?: string; month?: string; days?: string }> }) {
  const searchParams = await searchParamsPromise;
  const { sb, can } = await requireOwner();
  const tab = ['leave', 'machines', 'scorecard', 'roles', 'owners', 'pay'].includes(searchParams.tab || '') ? searchParams.tab! : 'employees';
  const tabs = [{ id: 'employees', label: 'Employees' }, { id: 'leave', label: 'Leave' }, { id: 'machines', label: 'Machine queue' }, { id: 'scorecard', label: 'Scorecard' }, { id: 'roles', label: 'Roles' }, { id: 'owners', label: 'Owners' }, ...(can('salary.view') ? [{ id: 'pay', label: 'Pay rates' }] : [])];
  const head = <>
    <Top title="Employees" sub="Manage your team, access levels and owner accounts.">
      {tab === 'employees' && <Link href="/employees/new" className="btn primary">+ New employee</Link>}
    </Top>
    <nav className="workspace-tabs" aria-label="Employee management">
      {tabs.map(t => <Link key={t.id} href={t.id === 'employees' ? '/employees' : '/employees?tab=' + t.id} className={tab === t.id ? 'active' : ''}>{t.label}</Link>)}
    </nav>
  </>;
  // these tabs load their own data, so nothing below runs for them
  if (tab === 'leave' || tab === 'machines' || tab === 'scorecard') return <div className="page-employees">{head}{tab === 'leave' ? <LeaveTab sb={sb} month={searchParams.month} /> : tab === 'machines' ? <MachinesTab sb={sb} /> : <ScorecardTab sb={sb} days={searchParams.days} />}</div>;
  const [directoryResult, workloadResult, rolesResult, permissionsResult, rolePermissionsResult, ownersResult] = await Promise.all([
    // This RPC is the intended staff-directory access path and avoids profile-table RLS blocking the roster.
    sb.rpc('staff_directory_v2'),
    sb.rpc('employee_workload'),
    sb.from('roles').select('id,name,description,is_owner,is_system').order('name'),
    sb.rpc('valid_permissions'),
    sb.from('role_permissions').select('role_id,permission'),
    sb.from('profiles').select('id,full_name,username,active,created_at').eq('role', 'owner').is('deleted_at', null).order('created_at')
  ]);
  const [ratesResult, payResult] = tab === 'pay' ? await Promise.all([sb.rpc('labour_staff_rates'), sb.from('employee_pay').select('user_id,pay_type,amount,hours_per_week')]) : [null, null];
  if (ratesResult?.error || payResult?.error) throw new Error('Could not load pay rates. Please refresh and try again.');
  const payBy = Object.fromEntries((payResult?.data || []).map((x: any) => [x.user_id, x]));
  const payPeople = (Array.isArray(ratesResult?.data) ? ratesResult!.data : []).map((x: any) => ({ id: x.id, name: x.name, pay_type: payBy[x.id]?.pay_type ?? null, amount: payBy[x.id] ? Number(payBy[x.id].amount) : null, hours_per_week: payBy[x.id] ? Number(payBy[x.id].hours_per_week) : null }));
  const profiles = (directoryResult.data || []).filter((person: any) => !person.deleted && person.role !== 'owner');
  const load = workloadResult.data || [];
  const roles = rolesResult.data || [];
  const permissionRows = permissionsResult.data || [];
  const rolePerms = rolePermissionsResult.data || [];
  const owners = ownersResult.data || [];
  const loadError = directoryResult.error;
  if (loadError || workloadResult.error) console.error('Employee directory query failed:', loadError || workloadResult.error);
  const w = Object.fromEntries((load || []).map((l: any) => [l.user_id, l]));
  const flattenPermissions = (value: any): string[] => {
    if (Array.isArray(value)) return value.flatMap(flattenPermissions);
    if (typeof value === 'string') return [value];
    if (value && typeof value === 'object') return Object.values(value).flatMap(flattenPermissions);
    return [];
  };
  const permissions = [...new Set(flattenPermissions(permissionRows))];
  return <div className="page-employees">
    {head}
    {tab === 'employees' ? (loadError ? <div className="card"><h2>Could not load employees</h2><p className="muted">The staff list could not be loaded. Refresh the page, and if it continues, contact your system administrator.</p><p className="muted" style={{ marginBottom: 0 }}>{loadError.message || 'An unexpected data error occurred.'}</p></div> : !profiles.length ? <Empty text="No employees yet. Employees cannot create their own accounts — you add them here." action={<Link className="btn primary" href="/employees/new">Add an employee</Link>} /> :
      <div className="card"><div className="tblwrap"><table className="tbl"><thead><tr><th>Name</th><th>Role</th><th className="r">Active jobs</th><th className="r">Overdue</th><th className="r">Completed</th><th>Status</th></tr></thead><tbody>
        {profiles.map((p: any) => <ClickableTableRow key={p.id} href={'/employees/' + p.id} className={(p.active ? '' : 'muted') + ' click'}><td data-label="Name"><Link href={'/employees/' + p.id}><b>{p.full_name}</b></Link></td><td data-label="Role">{p.role_name || (p.role && p.role !== 'owner' ? p.role : 'Unassigned role')}</td><td className="r" data-label="Active jobs">{w[p.id]?.active_jobs ?? 0}</td><td className="r" data-label="Overdue">{w[p.id]?.overdue_jobs ?? 0}</td><td className="r" data-label="Completed">{w[p.id]?.completed_jobs ?? 0}</td><td data-label="Status">{p.active ? <span className="badge b-accepted">Active</span> : <span className="badge b-rejected">Deactivated</span>}</td></ClickableTableRow>)}</tbody></table></div></div>) :
      tab === 'pay' ? <PayRates people={payPeople} canEdit={can('salary.manage')} /> :
      tab === 'roles' ? <RoleManager roles={roles || []} permissions={permissions} rolePerms={rolePerms || []} /> :
      <OwnerManager owners={owners || []} />}
  </div>;
}
