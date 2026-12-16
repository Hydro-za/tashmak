'use client';
import {useMemo,useState} from 'react';
import {useRouter} from 'next/navigation';
import {createStockMaterial,receiveStock,adjustStock,useStock,deleteDemoStock} from '@/lib/actions';
import ActionButton from '@/components/ActionButton';
import PurchaseOrders from '@/components/PurchaseOrders';
import {toast} from '@/components/ToastHost';

type Item={id:string;material_id:string|null;name:string;unit:string;quantity:number;minimum_quantity:number;supplier?:string|null;notes?:string|null};
type Movement={id:number;item_name:string;movement_type:string;quantity_change:number;quantity_after:number;note?:string|null;supplier?:string|null;performed_at:string;performed_by_name:string};
type LinkedProduct={id:string;name:string;data:any};
type PurchaseOrder={id:string;number:string;supplier:string;status:string;expected_date:string|null;notes:string|null;total:number;created_at:string;items:any[]};
const number=(value:number)=>Number(value||0).toLocaleString('en-ZA',{maximumFractionDigits:3});
const movementLabel=(type:string)=>type.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());

export default function StockManager({items:initial,movements,products=[],orders=[],initialView='inventory',isOwner=false,purchaseOrdersEnabled=true}:{items:Item[];movements:Movement[];products?:LinkedProduct[];orders?:PurchaseOrder[];initialView?:'inventory'|'purchase-orders';isOwner?:boolean;purchaseOrdersEnabled?:boolean}){
 const router=useRouter();const items=initial||[];const view=initialView;
 const [mode,setMode]=useState<'new'|'receive'|'adjust'|'use'|null>(null);
 const [selected,setSelected]=useState('');const [materialName,setMaterialName]=useState('');
 const [unit,setUnit]=useState('sheets');const [minimum,setMinimum]=useState('0');
 const [supplier,setSupplier]=useState('');const [quantity,setQuantity]=useState('');const [note,setNote]=useState('');const [busy,setBusy]=useState(false);
 const [search,setSearch]=useState('');const [stockFilter,setStockFilter]=useState<'all'|'low'|'healthy'|'out'>('all');
 // Build the material-to-product lookup once instead of scanning every product for each stock row/render.
 const linkedProductsByMaterial=useMemo(()=>{
  const map=new Map<string,string[]>();
  for(const product of products)for(const component of product.data?.components||[]){
   const materialId=component.materialId;
   if(!materialId)continue;
   const names=map.get(materialId)||[];
   if(!names.includes(product.name))names.push(product.name);
   map.set(materialId,names);
  }
  return map;
 },[products]);
 const linkedProducts=(materialId:string|null)=>materialId?linkedProductsByMaterial.get(materialId)||[]:[];
 const low=useMemo(()=>items.filter(i=>Number(i.quantity)<=Number(i.minimum_quantity)),[items]);
 const visibleItems=useMemo(()=>items.filter(i=>{
  const q=search.trim().toLowerCase();
  const matches=!q||[i.name,i.unit,i.supplier||'',...(i.material_id?linkedProductsByMaterial.get(i.material_id)||[]:[])].some(v=>v.toLowerCase().includes(q));
  const status=Number(i.quantity)<=0?'out':Number(i.quantity)<=Number(i.minimum_quantity)?'low':'healthy';
  return matches&&(stockFilter==='all'||status===stockFilter||(stockFilter==='low'&&status==='out'));
 }),[items,search,stockFilter,linkedProductsByMaterial]);
  const start=(next:'new'|'receive'|'adjust'|'use',id='')=>{setSelected(id);setMode(next);if(next==='new'){setMaterialName('');setUnit('sheets');}setQuantity(next==='adjust'?String(items.find(x=>x.id===id)?.quantity??0):next==='new'?'0':'');setMinimum('0');setNote('');setSupplier('');};
 async function run(fn:()=>Promise<any>){setBusy(true);try{const r=await fn();if(!r.ok){toast(r.error||'Could not save stock change','bad');return;}toast('Stock updated');setMode(null);setQuantity('');setNote('');setSupplier('');router.refresh();}catch{toast('Could not reach the server. No stock change was confirmed. Refresh and try again.','bad');}finally{setBusy(false);}}
 async function submit(){if(mode==='new')return run(()=>createStockMaterial(materialName,unit,Number(minimum),supplier,note,Number(quantity)));if(mode==='receive')return run(()=>receiveStock(selected,Number(quantity),supplier,note));if(mode==='adjust')return run(()=>adjustStock(selected,Number(quantity),note));if(mode==='use')return run(()=>useStock(selected,Number(quantity),note));}
 const invalid=busy|| (mode==='new'?(!materialName.trim()||!unit.trim()||quantity===''||!Number.isFinite(Number(quantity))||Number(quantity)<0||minimum===''||!Number.isFinite(Number(minimum))||Number(minimum)<0):(!selected||!quantity||!Number.isFinite(Number(quantity))||Number(quantity)<0||((mode==='receive'||mode==='use')&&Number(quantity)<=0)||((mode==='adjust'||mode==='use')&&note.trim().length<3)));
 const heading=mode==='new'?'Add raw material':mode==='receive'?'Receive stock':mode==='use'?'Record material usage':'Adjust stock quantity';
 return <div className="stock-page">
  <div className="stock-tabs" role="tablist" aria-label="Stock sections"><button type="button" role="tab" aria-selected={view==='inventory'} className={view==='inventory'?'on':''} onClick={()=>router.push('/stock')}>Inventory</button>{purchaseOrdersEnabled&&<button type="button" role="tab" aria-selected={view==='purchase-orders'} className={view==='purchase-orders'?'on':''} onClick={()=>router.push('/stock?view=purchase-orders')}>Purchase orders</button>}</div>
  {view==='purchase-orders'?<PurchaseOrders orders={orders} stock={items}/>:<>
  <section className="stock-overview" aria-label="Stock overview">
   <div className="stock-stat"><span className="stock-stat-icon">▦</span><div><span className="stock-stat-label">Tracked materials</span><strong>{items.length}</strong><small>Raw material types</small></div></div>
   <div className="stock-stat"><span className="stock-stat-icon stock-warn">!</span><div><span className="stock-stat-label">Low stock</span><strong>{low.length}</strong><small>At or below minimum</small></div></div>
   <div className="stock-stat"><span className="stock-stat-icon">◫</span><div><span className="stock-stat-label">Units tracked</span><strong>{new Set(items.map(i=>i.unit)).size}</strong><small>Different measurement units</small></div></div>
  </section>

  <section className="card stock-panel">
   <div className="stock-panel-head"><div><span className="stock-eyebrow">Inventory</span><h2>Raw materials</h2><p className="muted">Monitor quantities, minimum levels and suppliers in one place.</p></div><div className="stock-header-actions"><button type="button" className="btn primary stock-add" onClick={()=>start('new')}>＋ <span>Add material</span></button></div></div>
   {items.length>0&&<div className="stock-toolbar"><label className="stock-search"><span>Search stock</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search material, supplier or product…" /></label><div className="stock-filter-row" role="group" aria-label="Filter stock"><button type="button" className={stockFilter==='all'?'on':''} onClick={()=>setStockFilter('all')}>All <span>{items.length}</span></button><button type="button" className={stockFilter==='low'?'on':''} onClick={()=>setStockFilter('low')}>Low <span>{low.length}</span></button><button type="button" className={stockFilter==='out'?'on':''} onClick={()=>setStockFilter('out')}>Out of stock <span>{items.filter(i=>Number(i.quantity)<=0).length}</span></button><button type="button" className={stockFilter==='healthy'?'on':''} onClick={()=>setStockFilter('healthy')}>Healthy</button></div></div>}
   {items.length===0?<div className="stock-empty"><span className="stock-empty-icon">▦</span><b>Your stock list is empty</b><p className="muted">Add paper, vinyl, shirts or any other production supply you want to track.</p><button className="btn primary" onClick={()=>start('new')}>Add your first material</button></div>:
   <><div className="stock-table-wrap"><table className="tbl stock-table"><thead><tr><th>Material</th><th>Available</th><th>Minimum level</th><th>Supplier</th><th className="stock-actions-heading">Actions</th></tr></thead><tbody>{visibleItems.map(i=>{const isLow=Number(i.quantity)<=Number(i.minimum_quantity);return <tr key={i.id}><td><div className="stock-material-name">{i.name}</div><span className="stock-unit">{i.unit}</span>{linkedProducts(i.material_id).length>0&&<div className="stock-linked-products"><span>Used in</span>{linkedProducts(i.material_id).map(name=><span className="stock-product-chip" key={name}>{name}</span>)}</div>}</td><td><strong className="stock-quantity">{number(i.quantity)}</strong><span className="stock-unit"> {i.unit}</span></td><td>{number(i.minimum_quantity)} <span className="stock-unit">{i.unit}</span></td><td>{i.supplier||<span className="muted">Not set</span>}</td><td><div className="stock-row-actions"><button className="btn sm" onClick={()=>start('receive',i.id)}>Receive</button><button className="btn sm" onClick={()=>start('use',i.id)}>Record use</button><button className="btn sm" onClick={()=>start('adjust',i.id)}>Adjust</button></div>{isLow&&<span className="stock-low-label">Low stock</span>}</td></tr>})}</tbody></table></div>
   {visibleItems.length===0&&<div className="stock-filter-empty"><b>No matching stock items</b><p className="muted">Try another search or clear the selected filter.</p><button type="button" className="btn" onClick={()=>{setSearch('');setStockFilter('all');}}>Clear search and filters</button></div>}<div className="stock-mobile-list">{visibleItems.map(i=><article className="stock-mobile-item" key={i.id}><div className="stock-mobile-top"><div><b>{i.name}</b><span className="stock-unit">{i.unit}</span>{linkedProducts(i.material_id).length>0&&<div className="stock-linked-products"><span>Used in</span>{linkedProducts(i.material_id).map(name=><span className="stock-product-chip" key={name}>{name}</span>)}</div>}</div><strong className={Number(i.quantity)<=Number(i.minimum_quantity)?'stock-quantity-low':'stock-quantity'}>{number(i.quantity)} <small>{i.unit}</small></strong></div><div className="stock-mobile-meta"><span>Minimum <b>{number(i.minimum_quantity)} {i.unit}</b></span><span>Supplier <b>{i.supplier||'Not set'}</b></span></div><div className="stock-row-actions"><button className="btn sm" onClick={()=>start('receive',i.id)}>Receive</button><button className="btn sm" onClick={()=>start('use',i.id)}>Record use</button><button className="btn sm" onClick={()=>start('adjust',i.id)}>Adjust</button></div></article>)}</div></>}
   {isOwner&&items.some(i=>i.notes?.startsWith('DEMO TEST STOCK'))&&<div className="stock-demo-actions"><ActionButton action={deleteDemoStock} label="Delete demo stock" pendingLabel="Deleting…" className="btn danger" successText="Demo stock deleted" confirmText="This permanently removes only the seeded demo stock items and their stock movement history. Your real stock, catalogue materials and products will remain untouched." /></div>}
  </section>

  {mode&&<div className={mode === "new" ? "stock-modal-backdrop" : "stock-form-inline"} role={mode === "new" ? "presentation" : undefined} onClick={e=>{if(mode === "new" && e.target===e.currentTarget && !busy)setMode(null);}}>
  <section className={`card ${mode === "new" ? "stock-modal-card" : "stock-form-panel"}`} role={mode === "new" ? "dialog" : undefined} aria-modal={mode === "new" ? true : undefined} aria-labelledby={mode === "new" ? "stock-modal-title" : undefined} onClick={e=>e.stopPropagation()}>
   <div className="stock-form-heading"><div><span className="stock-eyebrow">Stock action</span><h2 id={mode === "new" ? "stock-modal-title" : undefined}>{heading}</h2><p className="muted">{mode==='new'?'Enter the raw material you want to track. It will be added to your stock list immediately.':'Record a clear stock movement for your inventory.'}</p></div><button type="button" className="btn stock-cancel" disabled={busy} onClick={()=>setMode(null)} aria-label="Close dialog">✕</button></div>
   {mode==='new'?<div className="stock-form-grid"><div className="field"><label>Material name *</label><input value={materialName} onChange={e=>setMaterialName(e.target.value)} maxLength={120} placeholder="e.g. 130gsm gloss paper, white T-shirts, DTF powder"/></div><div className="field"><label>Unit *</label><select value={unit} onChange={e=>setUnit(e.target.value)}><option value="sheets">Sheets</option><option value="m²">Square metres (m²)</option><option value="m">Metres (m)</option><option value="kg">Kilograms (kg)</option><option value="units">Units / pieces</option></select></div><div className="field"><label>Opening quantity</label><input type="number" min="0" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="Current quantity"/></div><div className="field"><label>Minimum stock level</label><input type="number" min="0" step="0.001" value={minimum} onChange={e=>setMinimum(e.target.value)}/></div><div className="field"><label>Supplier</label><input value={supplier} onChange={e=>setSupplier(e.target.value)} placeholder="Supplier name (optional)"/></div></div>
   :<div className="stock-form-grid"><div className="field"><label>Material *</label><select value={selected} onChange={e=>setSelected(e.target.value)}>{items.map(i=><option value={i.id} key={i.id}>{i.name}</option>)}</select></div><div className="field"><label>{mode==='receive'?'Quantity received':mode==='use'?'Quantity used':'New stock quantity'} *</label><input type="number" min="0" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="Enter quantity"/></div>{mode==='receive'&&<div className="field"><label>Supplier</label><input value={supplier} onChange={e=>setSupplier(e.target.value)} placeholder="Supplier name (optional)"/></div>}</div>}
   <div className="field stock-notes"><label>{mode==='adjust'?'Reason for adjustment *':mode==='use'?'Reason for use *':'Notes (optional)'}</label><textarea value={note} onChange={e=>setNote(e.target.value)} rows={2} placeholder={mode==='adjust'?'Explain why the quantity is changing…':mode==='use'?'What was this material used for?':'Add an optional note…'}/>{(mode==='adjust'||mode==='use')&&<span className="help">At least 3 characters are required for the stock history.</span>}</div>
   <div className="stock-form-actions"><button className="btn primary" disabled={invalid} onClick={submit}>{busy?'Saving…':'Save stock change'}</button><button className="btn" disabled={busy} onClick={()=>setMode(null)}>Cancel</button></div>
  </section>
 </div>}

  <section className="card stock-panel stock-history">
   <div className="stock-panel-head stock-history-head"><div><span className="stock-eyebrow">Audit trail</span><h2>Recent stock history</h2><p className="muted">A record of every stock adjustment, receipt and usage.</p></div><span className="stock-history-count">{movements.length} {movements.length===1?'movement':'movements'}</span></div>
   {movements.length===0?<div className="stock-history-empty"><span className="stock-empty-icon">↗</span><b>No stock history yet</b><p className="muted">Receipts, usage and adjustments will appear here automatically after your first stock change.</p></div>:<div className="stock-table-wrap"><table className="tbl stock-table"><thead><tr><th>Date</th><th>Material</th><th>Movement</th><th>Change</th><th>Balance after</th><th>Recorded by</th></tr></thead><tbody>{movements.map(m=><tr key={m.id}><td>{new Date(m.performed_at).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short'})}</td><td>{m.item_name}</td><td>{movementLabel(m.movement_type)}</td><td><strong className={m.quantity_change<0?'stock-change-negative':'stock-change-positive'}>{m.quantity_change>0?'+':''}{number(m.quantity_change)}</strong></td><td>{number(m.quantity_after)}</td><td>{m.performed_by_name}</td></tr>)}</tbody></table></div>}
  </section>
  </>}
 </div>;
}
