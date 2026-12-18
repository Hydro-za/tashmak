'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { testDataCleanupPreview, executeTestDataCleanup, normalDataCleanupPreview, executeNormalDataCleanup } from '@/lib/actions';
import { toast } from './ToastHost';

export default function TestDataCleanup() {
  const router = useRouter();
  const [preview, setPreview] = useState<any>(null);
  const [normalPreview, setNormalPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [testConfirmOpen, setTestConfirmOpen] = useState(false);
  const [testConfirmed, setTestConfirmed] = useState(false);
  const [normalConfirmOpen, setNormalConfirmOpen] = useState(false);
  const [normalConfirmed, setNormalConfirmed] = useState(false);

  async function load() {
    setBusy(true);
    const r = await testDataCleanupPreview();
    setBusy(false);
    if (r.ok) setPreview(r.data);
    else toast(r.error || 'Could not load test data preview', 'bad');
  }
  async function loadNormal() {
    setBusy(true);
    const r = await normalDataCleanupPreview();
    setBusy(false);
    if (r.ok) setNormalPreview(r.data);
    else toast(r.error || 'Could not load normal data preview', 'bad');
  }
  async function refreshAll() { await Promise.all([load(), loadNormal()]); }
  useEffect(() => { void refreshAll(); }, []);

  async function runTestCleanup() {
    if (!testConfirmOpen || !testConfirmed) return;
    setBusy(true);
    const r = await executeTestDataCleanup();
    setBusy(false);
    if (!r.ok) { toast(r.error || 'Test cleanup failed', 'bad'); return; }
    toast('Test data deleted');
    setTestConfirmOpen(false);
    setTestConfirmed(false);
    await refreshAll();
    router.refresh();
  }
  async function runNormalCleanup() {
    if (!normalConfirmOpen || !normalConfirmed) return;
    setBusy(true);
    const r = await executeNormalDataCleanup();
    setBusy(false);
    if (!r.ok) { toast(r.error || 'Normal data cleanup failed', 'bad'); return; }
    toast('Normal business records cleared');
    setNormalConfirmOpen(false);
    setNormalConfirmed(false);
    await refreshAll();
    router.refresh();
  }

  const testCount = Number(preview?.quotes || 0) + Number(preview?.jobs || 0);
  const normalCount = Number(normalPreview?.quotes || 0) + Number(normalPreview?.jobs || 0) + Number(normalPreview?.invoices || 0);

  return <>
    <section className="card" id="test-data">
      <h2>Delete test data</h2>
      <p className="muted">Only records explicitly marked as test data are included. Products, pricing, stock quantities and stock history, suppliers, purchase orders, employees and customer records are never deleted.</p>
      {preview && <div className="grid g2" style={{marginTop:12}}>
        {[[ 'Test quotes', preview.quotes ],[ 'Test jobs', preview.jobs ],[ 'Linked invoices', preview.invoices ],[ 'Protected jobs', preview.blocked_jobs ]].map(([label,n]) =>
          <div className="stat" key={String(label)}><span className="muted">{label}</span><strong>{String(n)}</strong></div>
        )}
      </div>}
      {preview?.blocked_jobs > 0 && <div className="alert info" style={{marginTop:12}}>Some test jobs are linked to normal jobs and will be left untouched.</div>}
      {testConfirmOpen ? <div className="alert bad" style={{marginTop:12}}>
        <b>Confirm permanent deletion</b>
        <p>This permanently deletes the previewed test quotes, jobs and their linked invoice, activity and attachment records.</p>
        <label className="chk"><input type="checkbox" checked={testConfirmed} onChange={e=>setTestConfirmed(e.target.checked)}/> I understand and want to delete these test records.</label>
        <div style={{display:'flex',gap:8,marginTop:12}}>
          <button className="btn danger" disabled={busy || !testConfirmed} onClick={runTestCleanup}>{busy?'Deleting…':'Confirm delete'}</button>
          <button className="btn" disabled={busy} onClick={()=>{setTestConfirmOpen(false);setTestConfirmed(false);}}>Cancel</button>
        </div>
      </div> : <div style={{display:'flex',gap:8,marginTop:14}}>
        <button className="btn" disabled={busy} onClick={load}>{busy?'Loading…':'Refresh preview'}</button>
        <button className="btn danger" disabled={busy || !preview || testCount===0} onClick={()=>setTestConfirmOpen(true)}>Delete test data</button>
      </div>}
    </section>

    <section className="card" id="normal-data" style={{marginTop:16}}>
      <h2>Clear normal business data</h2>
      <p className="muted">For a full operational reset. This clears saved quotes, jobs, invoices, invoice payments and their linked activity and attachment records that are not marked as test data. Test records are left for the separate test-data cleanup.</p>
      <div className="alert info" style={{marginTop:12}}>Customers, products and catalogue, pricing, stock quantities and stock history, suppliers, purchase orders, employees and system settings are kept.</div>
      {normalPreview && <div className="grid g2" style={{marginTop:12}}>
        {[[ 'Quotes', normalPreview.quotes ],[ 'Jobs', normalPreview.jobs ],[ 'Invoices', normalPreview.invoices ],[ 'Invoice payments', normalPreview.payments ],[ 'Attachment records', normalPreview.files ],[ 'Activity records', normalPreview.activity ],[ 'Protected linked jobs', normalPreview.protected_jobs || 0 ]].map(([label,n]) =>
          <div className="stat" key={String(label)}><span className="muted">{label}</span><strong>{String(n)}</strong></div>
        )}
      </div>}
      {normalConfirmOpen ? <div className="alert bad" style={{marginTop:12}}>
        <b>This is a full operational reset</b>
        <p>Only non-test quotes and eligible non-test jobs will be permanently deleted, along with their invoices, payments, linked activity and attachment records. Test records and parent jobs with linked child jobs are protected.</p>
        <label className="chk"><input type="checkbox" checked={normalConfirmed} onChange={e=>setNormalConfirmed(e.target.checked)}/> I understand this permanently deletes the previewed normal records, and I want to continue.</label>
        <div style={{display:'flex',gap:8,marginTop:12}}>
          <button className="btn danger" disabled={busy || !normalConfirmed} onClick={runNormalCleanup}>{busy?'Clearing…':'Confirm full reset'}</button>
          <button className="btn" disabled={busy} onClick={()=>{setNormalConfirmOpen(false);setNormalConfirmed(false);}}>Cancel</button>
        </div>
      </div> : <div style={{display:'flex',gap:8,marginTop:14}}>
        <button className="btn" disabled={busy} onClick={loadNormal}>{busy?'Loading…':'Refresh preview'}</button>
        <button className="btn danger" disabled={busy || !normalPreview || normalCount===0} onClick={()=>setNormalConfirmOpen(true)}>Clear normal data</button>
      </div>}
    </section>
  </>;
}
