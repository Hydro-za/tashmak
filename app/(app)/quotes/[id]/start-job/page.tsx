import { notFound, redirect } from 'next/navigation';
import { requirePerm } from '@/lib/session';
import { loadQuote } from '@/lib/quotes';
import { staffDirectory, awayHints } from '@/lib/jobs';
import MaterialsPanel from '@/components/MaterialsPanel';
import { materialNeeds, stockLevels } from '@/lib/stockLink';
import StartJobForm from '@/components/StartJobForm';
import { Top } from '@/components/ui';
import { todaySA } from '@/lib/labels';

export const dynamic = 'force-dynamic';
export default async function StartJobPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const { sb } = await requirePerm('sales.manage');
  const q = await loadQuote(sb, params.id); if (!q) notFound();
  if (q.job_id) redirect('/jobs/' + q.job_id);
  if (q.status !== 'accepted') return <><Top title={'Start job — ' + q.number} /><div className="alert warn">This quote must be marked as accepted before a job can start.</div></>;
  const [dir, away, { data: ss }, { data: machineRows }, { data: productRows }] = await Promise.all([staffDirectory(sb), awayHints(sb), sb.from('system_settings').select('key,value').in('key', ['jobs', 'workflow']),
    sb.from('machines').select('id,name').order('name'), sb.from('products').select('id,data')]);
  const machineName = Object.fromEntries((machineRows || []).map((m: any) => [m.id, m.name]));
  const productMachines = Object.fromEntries((productRows || []).map((p: any) => [p.id, [...new Set(((p.data?.machines || []) as any[]).map(x => machineName[x.machineId]).filter(Boolean))].join(', ')]));
  const s = Object.fromEntries((ss || []).map((r: any) => [r.key, r.value]));
  const d = new Date(todaySA() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(s.jobs?.defaultDueDays ?? 7));
  const emps = dir.filter(e => e.active && !e.deleted).map(e => ({ ...e, hint: away[e.id] }));
  const stockUsageMissing = q.items.some((item: any) => !item.item?.excludeInventory && !Array.isArray(item.item?.calc?.materialUsage));
  const needs = materialNeeds(q.items.map((i: any) => i.item?.excludeInventory ? [] : (i.item?.calc?.materialUsage || [])));
  const levels = needs.length ? await stockLevels(sb) : undefined;
  return (<>
    <Top title={'Start job — ' + q.number} sub={q.customers?.name} />
    {stockUsageMissing && <div className="alert warn"><b>Stock usage is not saved on this quote.</b> This older quote cannot automatically deduct its materials when production is completed. If it uses tracked stock, record that usage manually in Stock. This does not stop you starting the job.</div>}
    <MaterialsPanel needs={needs} levels={levels} showStockLink title="Materials and stock" />
    <StartJobForm quoteId={q.id} items={q.items.map((i: any) => ({ id: i.id, name: i.product_name, qty: Number(i.quantity), category: i.category_name || '', machine: productMachines[i.item?.productId] || '' }))} machines={(machineRows || []).map((m: any) => m.name)} designers={emps.filter(e => e.can_design)} producers={emps.filter(e => e.can_produce)}
      defaultDue={d.toISOString().slice(0, 10)} defaultPriority={s.jobs?.defaultPriority || 'normal'} defaultApproval={!!s.workflow?.designApprovalDefault} qcDefaults={s.workflow?.qcCategories || []} defaultDesign={s.workflow?.designDefault === 'yes' ? true : s.workflow?.designDefault === 'no' ? false : null} defaultInstructions={s.workflow?.defaultInstructions || ''} />
  </>);
}
