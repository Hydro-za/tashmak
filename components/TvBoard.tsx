'use client';
import { useEffect, useRef, useState } from 'react';
import Logo from './Logo';

type Job = { id: string; title: string; sub: string; stage: string; due: string; late: boolean; urgent: boolean };
const JOBS = 6, MACHINES = 6, READY = 4, AWAY = 2, TURN = 12_000;
/** The page of a list to show now; long lists turn page by page. */
const page = <T,>(list: T[], size: number, turn: number) => { const pages = Math.max(1, Math.ceil(list.length / size)), n = turn % pages; return { rows: list.slice(n * size, (n + 1) * size), label: pages > 1 ? `${n + 1} of ${pages}` : '' }; };

/** Wall board: pages turn by themselves, and a new urgent job flashes and beeps. */
export default function TvBoard({ now, counts, jobs, machines, ready, away }: { now: string; counts: [string, number, string][]; jobs: Job[]; machines: { name: string; now: string; more: number }[]; ready: { id: string; title: string; customer: string }[]; away: { name: string; until: string }[] }) {
  const [turn, setTurn] = useState(0); const [alert, setAlert] = useState(''); const seen = useRef<Set<string> | null>(null); const audio = useRef<AudioContext | null>(null);
  useEffect(() => { const id = setInterval(() => setTurn(t => t + 1), TURN); return () => clearInterval(id); }, []);
  useEffect(() => {
    const urgent = jobs.filter(j => j.urgent), fresh = seen.current ? urgent.filter(j => !seen.current!.has(j.id)) : [];
    seen.current = new Set(urgent.map(j => j.id));
    if (!fresh.length) return;
    setAlert(fresh.map(j => j.title + ' · ' + j.sub).join('  |  ')); setTurn(0);
    const ctx = audio.current;
    if (ctx) for (const [i, hz] of [880, 660, 880].entries()) { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + i * 0.3; o.frequency.value = hz; g.gain.setValueAtTime(0.3, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.28); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + 0.28); }
  }, [jobs]);
  useEffect(() => { if (!alert) return; const id = setTimeout(() => setAlert(''), 45_000); return () => clearTimeout(id); }, [alert]);
  // browsers only allow sound after a press, so this button switches it on
  const start = () => { audio.current ||= new AudioContext(); audio.current.resume(); if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
  const next = page(jobs, JOBS, turn), out = page(ready, READY, turn), busy = page(machines, MACHINES, turn), off = page(away, AWAY, turn);
  return <>
    <header><Logo width={190} /><div className="tv-time">{now}</div><button type="button" className="btn sm" onClick={start}>Full screen</button></header>
    {alert && <div className="tv-alert" role="alert">New urgent job: {alert}</div>}
    <div className="tv-count">{counts.map(([label, n, tone]) => <div key={label} className={n ? tone : ''}><b>{n}</b>{label}</div>)}</div>
    <div className="tv-main">
      <section><h2>Do this next <span>{next.label}</span></h2>
        {next.rows.map(j => <article key={j.id} className={'tv-job' + (j.late ? ' late' : j.urgent ? ' urgent' : '')}><b>{j.title}</b><em>{j.due}</em><span className="muted">{j.sub}</span><span className="muted">{j.urgent ? 'Urgent · ' : ''}{j.stage}</span></article>)}
        {!jobs.length && <p className="muted">No open jobs.</p>}</section>
      <div className="tv-side">
        <section><h2>Machines <span>{busy.label}</span></h2>{busy.rows.map(m => <div className="tv-line" key={m.name}><b>{m.name}</b><span className={m.now === 'Free' ? 'muted' : ''}>{m.now}{m.more > 0 && ` + ${m.more} more`}</span></div>)}</section>
        <section><h2>Ready to hand over <span>{out.label}</span></h2>{out.rows.map(j => <div className="tv-line" key={j.id}><b>{j.title}</b><span className="muted">{j.customer}</span></div>)}{!ready.length && <p className="muted">Nothing waiting.</p>}</section>
        {!!away.length && <section><h2>On leave today <span>{off.label}</span></h2>{off.rows.map((a, i) => <div className="tv-line" key={i}><b>{a.name}</b><span className="muted">until {a.until}</span></div>)}</section>}
      </div>
    </div>
  </>;
}
