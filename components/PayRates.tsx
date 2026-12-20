'use client';
import { useState } from 'react';
import ActionButton from './ActionButton';
import { setEmployeePay } from '@/lib/actions';
import { money } from '@/lib/labels';

type Person = { id: string; name: string; pay_type: string | null; amount: number | null; hours_per_week: number | null };
const TYPES: [string, string][] = [['monthly', 'Monthly salary'], ['weekly', 'Weekly wage'], ['daily', 'Daily rate'], ['hourly', 'Hourly rate']];

// Same formula as public.employee_hourly_cost: a month is 52/12 weeks, a day is a fifth of the week.
export const hourlyCost = (type: string, amount: number, hours: number) =>
  !(amount > 0 && hours > 0) ? 0 : Math.round((type === 'hourly' ? amount : type === 'daily' ? amount / (hours / 5) : type === 'weekly' ? amount / hours : amount * 12 / 52 / hours) * 100) / 100;

function Row({ p, canEdit }: { p: Person; canEdit: boolean }) {
  const [type, setType] = useState(p.pay_type || 'monthly');
  const [amount, setAmount] = useState(p.amount != null ? String(p.amount) : '');
  const [hours, setHours] = useState(String(p.hours_per_week ?? 45));
  const rate = hourlyCost(type, Number(amount), Number(hours));
  return <tr>
    <td data-label="Person"><b>{p.name}</b>{p.pay_type == null && <div className="small muted">No pay set</div>}</td>
    <td data-label="Paid"><select aria-label={'How ' + p.name + ' is paid'} value={type} disabled={!canEdit} onChange={e => setType(e.target.value)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
    <td data-label="Amount (R)"><input aria-label={'Pay amount for ' + p.name} type="number" inputMode="decimal" min="0" step="any" value={amount} disabled={!canEdit} onChange={e => setAmount(e.target.value)} /></td>
    <td data-label="Hours / week"><input aria-label={'Hours per week for ' + p.name} type="number" inputMode="decimal" min="1" max="100" step="any" value={hours} disabled={!canEdit} onChange={e => setHours(e.target.value)} /></td>
    <td data-label="Cost / hour" className="r">{rate > 0 ? money(rate) : '—'}</td>
    {canEdit && <td><ActionButton action={setEmployeePay} args={[p.id, type, Number(amount), Number(hours)]} label="Save" pendingLabel="Saving…" className="btn sm" successText={'Pay saved for ' + p.name} disabled={!(rate > 0)} /></td>}
  </tr>;
}

export default function PayRates({ people, canEdit }: { people: Person[]; canEdit: boolean }) {
  return <div className="card">
    <h2>Pay rates</h2>
    <p className="muted">Used for labour cost in the calculator. Pick who does the work on a quote line and labour is costed at their hourly cost.</p>
    <div className="tblwrap"><table className="tbl"><thead><tr><th>Person</th><th>Paid</th><th>Amount (R)</th><th>Hours / week</th><th className="r">Cost / hour</th>{canEdit && <th />}</tr></thead>
      <tbody>{people.map(p => <Row key={p.id} p={p} canEdit={canEdit} />)}</tbody></table></div>
    {!people.length && <p className="muted">No active people yet.</p>}
  </div>;
}
