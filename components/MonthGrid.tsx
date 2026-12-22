'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { updateJobDetails } from '@/lib/actions';
import { holiday, monthDays, monthLabel, shiftMonth } from '@/lib/leave';
import { toast } from './ToastHost';

export type CalEvent = { id: string; day: string; label: string; sub?: string; href: string; tone?: string; version?: number };
const day2 = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-ZA', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));

/** A month with a few entries per day; on phones only days with entries are listed. With jobs, dragging a job to another day changes its due date. */
export default function MonthGrid({ month, today, events, base, jobs }: { month: string; today: string; events: CalEvent[]; base: string; jobs?: boolean }) {
  const router = useRouter(); const [drag, setDrag] = useState<CalEvent | null>(null); const [over, setOver] = useState(''); const [busy, setBusy] = useState(false);
  const byDay: Record<string, CalEvent[]> = {}; for (const e of events) (byDay[e.day] ||= []).push(e);
  const link = (m: string) => base + (base.includes('?') ? '&' : '?') + 'month=' + m;
  async function drop(day: string) {
    const e = drag; setDrag(null); setOver(''); if (!e || busy || e.day === day) return;
    setBusy(true); const r = await updateJobDetails(e.id, { due_date: day }, e.version).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any)); setBusy(false);
    if (r.ok) toast(`${e.label} is now due ${day2(day, { day: 'numeric', month: 'short' })}`); else toast(r.error || 'Could not move the job', 'bad');
    router.refresh();
  }
  return <section className="card cal" aria-busy={busy || undefined}>
    <div className="cal-head"><h2>{monthLabel(month)}</h2><div><Link className="btn sm" href={link(shiftMonth(month, -1))} aria-label="Previous month">←</Link><Link className="btn sm" href={link(today.slice(0, 7))}>Today</Link><Link className="btn sm" href={link(shiftMonth(month, 1))} aria-label="Next month">→</Link></div></div>
    <div className="cal-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div className="cal-dow" key={d} aria-hidden="true">{d}</div>)}
      {monthDays(month).map(d => <div key={d} className={'cal-day' + (d.slice(0, 7) !== month ? ' out' : '') + (d === today ? ' today' : '') + (over === d ? ' over' : '') + (byDay[d] || holiday(d) ? '' : ' none')}
        onDragOver={jobs && drag ? e => { e.preventDefault(); if (over !== d) setOver(d); } : undefined} onDrop={jobs && drag ? e => { e.preventDefault(); drop(d); } : undefined}>
        <span className="cal-num"><b>{Number(d.slice(8))}</b><i>{day2(d, { weekday: 'long', month: 'short' })}</i></span>
        {holiday(d) && <span className="cal-hol">{holiday(d)}</span>}
        {(byDay[d] || []).map((e, i) => <Link key={e.id + i} href={e.href} className={'cal-ev ' + (e.tone || '')} title={e.label + (e.sub ? ' · ' + e.sub : '')} draggable={!!jobs && !busy} onDragStart={jobs ? ev => { ev.dataTransfer.effectAllowed = 'move'; setDrag(e); } : undefined} onDragEnd={jobs ? () => { setDrag(null); setOver(''); } : undefined}><b>{e.label}</b>{e.sub && <span>{e.sub}</span>}</Link>)}
      </div>)}
    </div>
    {!events.some(e => e.day.startsWith(month)) && <p className="muted cal-empty">Nothing in {monthLabel(month)}.</p>}
  </section>;
}
