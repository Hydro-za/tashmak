'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createEmployee, resetEmployeePassword, updateEmployee, setEmployeeActive } from '@/lib/actions';
import { toast } from './ToastHost';
import PasswordInput from './PasswordInput';
type Role = { id: string; name: string; description?: string | null };
const genPw = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; const a = new Uint32Array(10); crypto.getRandomValues(a); return Array.from(a, n => c[n % c.length]).join(''); };
function RoleChoices({roles,selected,onChange}:{roles:Role[];selected:string[];onChange:(ids:string[])=>void}) {
 return <div className="grid g2">{roles.map(r=><label key={r.id} style={{display:'flex',alignItems:'center',gap:10,padding:'10px 12px',border:'1px solid var(--line)',borderRadius:10,cursor:'pointer'}}><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>onChange(e.target.checked?[...selected,r.id]:selected.filter(x=>x!==r.id))}/><span><b>{r.name}</b>{r.description?<span className="muted" style={{display:'block',fontSize:13}}>{r.description}</span>:null}</span></label>)}</div>;
}
export function CreateEmployeeForm({ roles }: { roles: Role[] }) {
 const router=useRouter(); const [v,setV]=useState({username:'',fullName:'',email:'',roleIds:roles[0]?[roles[0].id]:[],password:''}); const [busy,setBusy]=useState(false); const [err,setErr]=useState(''); const [made,setMade]=useState<any>(null); const lock=useRef(false);
 async function submit(e:React.FormEvent){e.preventDefault();if(lock.current)return;setErr('');if(!v.roleIds.length){setErr('Select at least one role for this employee.');return;}if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())){setErr('Enter a valid employee email address.');return;}if(v.password.length<8){setErr('Temporary password must be at least 8 characters.');return;}lock.current=true;setBusy(true);const r=await createEmployee(v).catch(()=>({ok:false,error:'Could not reach the server.'} as any));lock.current=false;setBusy(false);if(r.ok){setMade({...v,id:r.data});toast('Employee created');router.refresh();}else setErr(r.error||'Could not create the employee');}
 if(made)return <div className="card"><div className="alert ok"><b>{made.fullName} can now sign in.</b></div><p>Give them these details (they must choose a new password at first sign-in):</p><div className="metric"><div>Username: <b>{made.username.toLowerCase()}</b></div><div>Temporary password: <b>{made.password}</b></div></div><p className="muted">This password is shown only now and is not stored anywhere readable.</p><button className="btn" onClick={()=>router.push('/employees')}>Done</button></div>;
 const slug=(n:string)=>n.trim().toLowerCase().replace(/[^a-z0-9]+/g,'.').replace(/^\.+|\.+$/g,'').slice(0,32);
 const [userTouched,setUserTouched]=useState(false);
 const onName=(fullName:string)=>setV(p=>({...p,fullName,username:userTouched?p.username:slug(fullName)}));
 const weak=v.password.length>0&&v.password.length<8;
 return <form onSubmit={submit} className="stack-form">
  <section className="card"><h2>1. Who are they</h2><div className="grid g2">
   <div className="field"><label htmlFor="emp-name">Full name *</label><input id="emp-name" value={v.fullName} onChange={e=>onName(e.target.value)} required autoComplete="off"/></div>
   <div className="field"><label htmlFor="emp-email">Email *</label><input id="emp-email" type="email" autoComplete="off" value={v.email} onChange={e=>setV({...v,email:e.target.value})} required/><div className="help">Used for job notifications and password recovery.</div></div>
  </div></section>
  <section className="card"><h2>2. What can they do</h2>
   <RoleChoices roles={roles} selected={v.roleIds} onChange={roleIds=>setV({...v,roleIds})}/>
   <div className="help">Select one or more roles. Access from selected roles is combined. <a href="/employees?tab=roles">Manage roles and permissions</a></div>
  </section>
  <section className="card"><h2>3. How they sign in</h2><div className="grid g2">
   <div className="field"><label htmlFor="emp-user">Username *</label><input id="emp-user" autoCapitalize="none" autoComplete="off" value={v.username} onChange={e=>{setUserTouched(true);setV({...v,username:e.target.value});}} required/><div className="help">3–32 letters, numbers, dot, dash, underscore. Suggested from the name.</div></div>
   <div className="field"><label htmlFor="emp-pw">Temporary password *</label><div style={{display:'flex',gap:6}}><PasswordInput value={v.password} onChange={password=>setV({...v,password})} autoComplete="new-password" required/><button type="button" className="btn" onClick={()=>setV({...v,password:genPw()})}>Generate</button></div><div className="help" style={weak?{color:'var(--bad)'}:undefined}>At least 8 characters. They must choose their own at first sign-in.</div></div>
  </div></section>
  {err&&<div className="alert bad" role="alert">{err}</div>}
  <div><button className="btn primary save-sticky" disabled={busy||!roles.length}>{busy?'Creating…':'Create employee'}</button></div>
 </form>;
}
export function EmployeeAdmin({e,roles,assignedRoleIds}:{e:any;roles:Role[];assignedRoleIds:string[]}) {
 const router=useRouter();const [name,setName]=useState(e.full_name);const [roleIds,setRoleIds]=useState(assignedRoleIds.length?assignedRoleIds:(e.role_id?[e.role_id]:[]));const [phone,setPhone]=useState(e.phone||'');const [email,setEmail]=useState(e.recovery_email||'');const [busy,setBusy]=useState(false);const [pw,setPw]=useState('');
 async function save(){if(!roleIds.length){toast('Select at least one role','bad');return;}setBusy(true);const r=await updateEmployee(e.id,name,roleIds,phone,email);setBusy(false);if(r.ok){toast('Saved');router.refresh();}else toast(r.error||'Could not save','bad');}
 async function reset(){if(pw.length<8){toast('Temporary password must be at least 8 characters','bad');return;}if(!window.confirm('Reset this employee password? They must choose a new one at next sign-in.'))return;setBusy(true);const r=await resetEmployeePassword(e.id,pw);setBusy(false);if(r.ok){toast('Password reset. Temporary password: '+pw);setPw('');}else toast(r.error||'Could not reset','bad');}
 async function toggle(){if(!window.confirm(e.active?'Deactivate this account? They will be signed out and unable to log in. Their history is kept.':'Re-activate this account?'))return;setBusy(true);const r=await setEmployeeActive(e.id,!e.active);setBusy(false);if(r.ok){toast(e.active?'Deactivated':'Activated');router.refresh();}else toast(r.error||'Could not change','bad');}
 return <div className="card"><h2>Account</h2><div className="grid g2"><div className="field"><label>Name</label><input value={name} onChange={ev=>setName(ev.target.value)}/></div><div className="field"><label>Phone</label><input value={phone} onChange={ev=>setPhone(ev.target.value)}/></div><div className="field"><label>Employee email *</label><input type="email" value={email} onChange={ev=>setEmail(ev.target.value)} required/></div><div className="field" style={{gridColumn:'1 / -1'}}><label>Roles (select one or more)</label><RoleChoices roles={roles} selected={roleIds} onChange={setRoleIds}/><div className="help">Permissions from all selected roles are combined.</div></div></div>
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10,alignItems:'end'}}><button className="btn primary" onClick={save} disabled={busy||!roleIds.length}>Save</button>
 <div className="field" style={{flex:1,minWidth:200}}><label>New temporary password</label><div style={{display:'flex',gap:6}}><PasswordInput value={pw} onChange={setPw} autoComplete="new-password"/><button className="btn" onClick={()=>setPw(genPw())}>Generate</button><button className="btn" onClick={reset} disabled={busy}>Reset password</button></div></div>
 <button className={'btn '+(e.active?'danger':'primary')} onClick={toggle} disabled={busy}>{e.active?'Deactivate account':'Activate account'}</button></div></div>;
}
