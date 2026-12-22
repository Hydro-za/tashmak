import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, JobStatus, PrioBadge, DueFlag, Empty, SortTh } from '@/components/ui';
import { isCompletedJob, fmtDate, JOB_STATUS, todaySA, overdueDays } from '@/lib/labels';
import { sortJobs, staffNames } from '@/lib/jobs';
import { sortRows } from '@/lib/sort';
import { orIlike } from '@/lib/search';
import ClickableTableRow from '@/components/ClickableTableRow';
const JOB_LIMIT = 600;
export const dynamic = 'force-dynamic';
type SearchParams = { q?: string; status?: string; due?: string; archived?: string; sort?: string; dir?: string };
function readiness(job: any) {
  if (job.status === 'ready_invoice') return 'Invoice';
  if (['collected', 'delivered'].includes(job.status)) return 'Invoice preparation';
  if (job.status === 'ready_delivery') return 'Ready for delivery';
  if (job.status === 'ready_collection') return 'Ready for collection';
  return null;
}
export default async function Jobs({ searchParams: searchParamsPromise }: { searchParams: Promise<SearchParams> }) {
  const searchParams = await searchParamsPromise;
 const me=await requirePerm('jobs.view_all'); const archived=searchParams.archived==='1';
 const status=['active','completed','ready_handoff',...Object.keys(JOB_STATUS)].includes(searchParams.status||'')?searchParams.status||'active':'active';
 const due=['today','overdue'].includes(searchParams.due||'')?searchParams.due:null;
 const term=(searchParams.q||'').trim().toLowerCase();
 // Filter on the server so jobs older than the newest LIMIT stay findable and the tab counts are exact.
 let query=me.sb.from('jobs').select('id,number,title,customer_name,priority,status,due_date,created_at,completed_at,updated_at,job_items(product_name),job_assignments(user_id,active)').order('created_at',{ascending:false}).limit(JOB_LIMIT);
 query=archived?query.not('archived_at','is',null):query.is('archived_at',null);
 if(!archived) query=status==='active'?query.not('status','in','(job_done,cancelled)'):status==='ready_handoff'?query.in('status',['ready_collection','ready_delivery']):query.eq('status',status==='completed'?'job_done':status);
 let itemIds:string[]=[];
// shortcut: product-name search matches at most 40 jobs (ids travel in the URL), upgrade to an RPC if that bites.
 const pm=orIlike(term,['product_name']);
 if(pm){const {data:hit}=await me.sb.from('job_items').select('job_id').or(pm).order('job_id').limit(40);itemIds=[...new Set((hit||[]).map((x:any)=>x.job_id))];}
 const match=orIlike(term,['number','title','customer_name'],itemIds.length?[`id.in.(${itemIds.join(',')})`]:[]); if(match) query=query.or(match);
 const count=(f:(q:any)=>any)=>f(me.sb.from('jobs').select('id',{count:'exact',head:true}).is('archived_at',null));
 const [{data:jobData,error},activeR,completedR,cancelledR]=await Promise.all([query,count(q=>q.not('status','in','(job_done,cancelled)')),count(q=>q.eq('status','job_done')),count(q=>q.eq('status','cancelled'))]);
 if(error) throw new Error('Could not load jobs: '+error.message);
 const all=jobData||[];
 const names=await staffNames(me.sb);
 // Embedded relations: no giant `in (...)` id list (that hit the URL length limit at a few hundred jobs).
 const itemMap:Record<string,any[]>={},assignMap:Record<string,any[]>={};for(const j of all as any[]){itemMap[j.id]=j.job_items||[];assignMap[j.id]=j.job_assignments||[];}
 const activeCount=activeR.count||0,completedCount=completedR.count||0,cancelledCount=cancelledR.count||0;
 const statusMatches=(j:any)=>status==='active'?!isCompletedJob(j)&&j.status!=='cancelled':status==='completed'?isCompletedJob(j):status==='ready_handoff'?['ready_collection','ready_delivery'].includes(j.status):status==='ready_invoice'?j.status==='ready_invoice':j.status===status;
 const dueMatches=(j:any)=>due==='today'?!isCompletedJob(j)&&j.status!=='cancelled'&&j.due_date===todaySA():due==='overdue'?overdueDays(j.due_date,j.status)>0:true;
 const sorted=all.filter((j:any)=>(archived||(statusMatches(j)&&dueMatches(j))))
 .sort(status==='completed'?(a:any,b:any)=>String(b.completed_at||b.updated_at).localeCompare(String(a.completed_at||a.updated_at)):sortJobs);
 const rows=sortRows(sorted,{job:(j:any)=>j.number,customer:(j:any)=>j.customer_name,status:(j:any)=>(JOB_STATUS[j.status]||{label:j.status}).label,created:(j:any)=>j.created_at,due:(j:any)=>status==='completed'?(j.completed_at||j.updated_at):j.due_date},searchParams.sort,searchParams.dir);
 const filterLabel=status==='ready_handoff'?'Ready for handoff':status==='active'?'Active jobs':status==='completed'?'Completed jobs':status==='cancelled'?'Cancelled jobs':JOB_STATUS[status]?.label||'Jobs';
 const getName=(j:any)=>j.title||(itemMap[j.id]||[]).map((i:any)=>i.product_name).slice(0,2).join(', ')||j.number;
 return <div className="page-jobs"><Top title="Jobs" sub="Jobs are created from accepted quotes."><Link href="/jobs/calendar" className="btn">Calendar</Link></Top>
 <div className="job-switch tabs seg-tabs" role="tablist"><Link className={status==='active'&&!archived?'on':''} href="/jobs">Active ({activeCount})</Link><Link className={status==='completed'&&!archived?'on':''} href="/jobs?status=completed">Completed ({completedCount})</Link><Link className={status==='cancelled'&&!archived?'on':''} href="/jobs?status=cancelled">Cancelled ({cancelledCount})</Link><Link className={archived?'on':''} href={archived?'/jobs':'/jobs?archived=1'}>Archived</Link></div>
 {!archived&&['active','design','queued','in_production','qc','rework','ready_handoff','ready_invoice'].includes(status)&&<div className="chips" aria-label="Filter by stage">{[['All active','active',''],['Due today','active','today'],['Overdue','active','overdue'],['Design','design',''],['Queued','queued',''],['In production','in_production',''],['Quality check','qc',''],['Rework','rework',''],['Ready for handoff','ready_handoff',''],['Ready for invoice','ready_invoice','']].map(([label,st,dueKey])=><Link key={label} className={status===st&&(due||'')===dueKey?'on':''} href={{pathname:'/jobs',query:{...(st!=='active'?{status:st}:{}),...(dueKey?{due:dueKey}:{}),...(searchParams.q?{q:searchParams.q}:{})}}}>{label}</Link>)}</div>}
 <form className="card jobs-search" action="/jobs">{status!=='active'&&<input type="hidden" name="status" value={status}/>}{due&&<input type="hidden" name="due" value={due}/>}{archived&&<input type="hidden" name="archived" value="1"/>}<input name="q" defaultValue={searchParams.q||''} placeholder="Search job number, name, customer or product" aria-label="Search jobs"/><button className="btn">Search</button></form>
 {!archived&&(status!=='active'||due)&&<div className="rowline sub"><span>Showing {filterLabel}{due==='today'?' due today':due==='overdue'?' and overdue':''}</span><Link href="/jobs">Clear filters</Link></div>}
 {all.length>=JOB_LIMIT&&<p className="muted">Showing the newest {JOB_LIMIT} jobs. Use search to find older ones.</p>}
 {!rows.length?<Empty text={archived?'No archived jobs found.':due==='today'?'No jobs are due today.':due==='overdue'?'No overdue jobs.':status==='completed'?'No completed jobs yet.':status==='cancelled'?'No cancelled jobs.':status!=='active'?`No ${filterLabel.toLowerCase()} jobs.`:'No active jobs. Jobs start from an accepted quote.'} action={archived||status!=='active'||due||term?<Link className="btn" href="/jobs">Show all active jobs</Link>:me.can('sales.manage')?<Link className="btn primary" href="/quotes">Go to quotes</Link>:undefined}/>:<div className="card jobs-table"><div className="tblwrap"><table className="tbl"><thead><tr><SortTh label="Job" k="job" path="/jobs" params={searchParams}/><SortTh label="Customer" k="customer" path="/jobs" params={searchParams}/><th>Assigned to</th><SortTh label="Status" k="status" path="/jobs" params={searchParams}/><th>Ready for</th><SortTh label="Created" k="created" path="/jobs" params={searchParams}/><SortTh label={status==='completed'?'Completed':'Due'} k="due" path="/jobs" params={searchParams}/></tr></thead><tbody>{rows.map((j:any)=>{const team=(assignMap[j.id]||[]).filter((a:any)=>a.active).map((a:any)=>names[a.user_id]).filter(Boolean);const ready=readiness(j);return <ClickableTableRow key={j.id} href={'/jobs/' + j.id} className="click"><td data-label="Job"><Link href={'/jobs/'+j.id}><b>{getName(j)}</b></Link><div className="muted">{j.number} <PrioBadge p={j.priority}/></div></td><td data-label="Customer">{j.customer_name||'—'}</td><td data-label="Assigned to">{team.length?team.join(', '):<span className="muted">Not assigned</span>}</td><td data-label="Status"><JobStatus job={j}/></td><td data-label="Ready for">{ready?<span className="badge b-converted">{ready}</span>:<span className="muted">—</span>}</td><td data-label="Created">{fmtDate(j.created_at)}</td><td data-label={status==='completed'?'Completed':'Due'}>{status==='completed'?fmtDate(j.completed_at||j.updated_at):<>{fmtDate(j.due_date)}<div><DueFlag due={j.due_date} status={j.status}/></div></>}</td></ClickableTableRow>})}</tbody></table></div></div>}
 </div>;
}
