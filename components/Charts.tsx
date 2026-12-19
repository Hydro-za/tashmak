import Link from 'next/link';
import type { Point } from '@/lib/charts';

const W = 600, H = 180;

/** Smooth area chart of weekly values; one accent, muted grid, native tooltips per week. */
export function TrendChart({ points, format, label, tip = 'Week of' }: { points: Point[]; format: (v: number) => string; label: string; tip?: string }) {
  const max = Math.max(...points.map(p => p.value), 0) || 1, min = Math.min(...points.map(p => p.value), 0); // min < 0 only when credits outweigh sales
  const xy = points.map((p, i) => [points.length === 1 ? W / 2 : (i / (points.length - 1)) * W, H - ((p.value - min) / (max - min)) * (H - 12) - 4] as const);
  const line = xy.map(([x, y], i) => i ? `C${(xy[i - 1][0] + x) / 2},${xy[i - 1][1]} ${(xy[i - 1][0] + x) / 2},${y} ${x},${y}` : `M${x},${y}`).join(' ');
  const last = xy[xy.length - 1];
  const step = Math.ceil(points.length / 6);
  return <figure className="trend" aria-label={label + ': ' + points.map(p => `${p.label} ${format(p.value)}`).join(', ')}>
    <div className="trend-plot">
      <span className="trend-max">{format(max)}</span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="trendfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--blue)" stopOpacity=".28" /><stop offset="1" stopColor="var(--blue)" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="trend-grid" vectorEffect="non-scaling-stroke" />)}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#trendfill)" />
        <path d={line} className="trend-line" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => <rect key={p.start} x={xy[i][0] - W / points.length / 2} y="0" width={W / points.length} height={H} fill="transparent"><title>{`${tip ? tip + " " : ""}${p.label}: ${format(p.value)}`}</title></rect>)}
      </svg>
      <span className="trend-dot" style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%` }} />
    </div>
    <div className="trend-x">{points.map((p, i) => <span key={p.start}>{i % step === 0 || i === points.length - 1 ? p.label : ''}</span>)}</div>
  </figure>;
}

/** One bar split by stage; each stage links to its filtered job list. */
export function PipelineBar({ stages }: { stages: { label: string; value: number; href: string }[] }) {
  const total = stages.reduce((s, x) => s + x.value, 0);
  return <div className="pipeline">
    <div className="pipeline-bar" role="img" aria-label={stages.map(s => `${s.label} ${s.value}`).join(', ')}>
      {total ? stages.filter(s => s.value).map((s, i) => <span key={s.label} className={'seg seg-' + stages.indexOf(s)} style={{ flexGrow: s.value }} title={`${s.label}: ${s.value}`} />) : <span className="seg seg-empty" style={{ flexGrow: 1 }} />}
    </div>
    <div className="pipeline-legend">{stages.map((s, i) => <Link key={s.label} href={s.href}><span className={'dot seg-' + i} aria-hidden="true" />{s.label}<b>{s.value}</b></Link>)}</div>
  </div>;
}

/** Ranked list with thin proportional bars. */
export function BarList({ rows, empty = 'No data in this period.', format = String }: { rows: [string, number][]; empty?: string; format?: (v: number) => string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  const max = rows[0][1] || 1;
  return <ul className="barlist">{rows.map(([k, v]) => <li key={k}>
    <div className="barlist-row"><span title={k}>{k}</span><b>{format(v)}</b></div>
    <span className="barlist-track" aria-hidden="true"><span style={{ width: `${Math.max(2, Math.min(100, (v / max) * 100))}%` }} /></span>
  </li>)}</ul>;
}
