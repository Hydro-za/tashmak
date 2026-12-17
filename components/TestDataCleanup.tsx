'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { testDataCleanupPreview, executeTestDataCleanup } from '@/lib/actions';
import { toast } from './ToastHost';

export default function TestDataCleanup() {
 const router=useRouter(); const [preview,setPreview]=useState<any>(null); const [busy,setBusy]=useState(false); const [confirm,setConfirm]=useState(false);
 async function load(){setBusy(true);const r=await testDataCleanupPreview();setBusy(false);if(r.ok)setPreview(r.data);else toast(r.error||'Could not load test data preview','bad');}
 useEffect(()=>{void load();},[]);
 async function run(){if(!confirm)return;setBusy(true);const r=await executeTestDataCleanup();setBusy(false);if(!r.ok){toast(r.error||'Cleanup failed','bad');return;}toast('Test data deleted');setConfirm(false);await load();router.refresh();}
 return <section className="card" id="test-data"><h2>Delete test data</h2><p className="muted">Only records explicitly marked as test data are included. Products, pricing, stock quantities and stock history, suppliers, purchase orders, employees and customer records are never deleted.</p>
 {preview&&<div className="grid g2" style={{marginTop:12}}>{[['Test quotes',preview.quotes],['Test jobs',preview.jobs],['Linked invoices',preview.invoices],['Protected jobs',preview.blocked_jobs]].map(([label,n])=><div className="stat" key={String(label)}><span className="muted">{label}</span><strong>{String(n)}</strong></div>)}</div>}
 {preview?.blocked_jobs>0&&<div className="alert info" style={{marginTop:12}}>Some test jobs are linked to non-test jobs and will be left untouched.</div>}
 {confirm?<div className="alert bad" style={{marginTop:12}}><b>Confirm permanent deletion</b><p>This will permanently delete the previewed test records and their directly linked job files, activity and invoice records. Stock records and quantities are not changed.</p><label className="chk"><input type="checkbox" checked={!!confirm} onChange={e=>setConfirm(e.target.checked)}/> I understand and want to delete these test records.</label><div style={{display:'flex',gap:8,marginTop:12}}><button className="btn danger" disabled={busy} onClick={run}>{busy?'Deleting…':'Confirm delete'}</button><button className="btn" onClick={()=>setConfirm(false)}>Cancel</button></div></div>
 :<div style={{display:'flex',gap:8,marginTop:14}}><button className="btn" disabled={busy} onClick={load}>{busy?'Loading…':'Refresh preview'}</button><button className="btn danger" disabled={busy||!preview||(preview.quotes+preview.jobs)===0} onClick={()=>setConfirm(true)}>Delete test data</button></div>}
 </section>;
}
