'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type PickOption = { id: string; label: string; hint?: string | null };
type Props = { options: PickOption[]; value: string[]; onChange: (ids: string[]) => void; multi?: boolean; placeholder: string; searchLabel?: string; empty?: string; label: string; allowNew?: boolean };

/** Compact dropdown with a search box: one choice, or several with multi. allowNew also accepts typed text that is not in the list. */
export default function PickMenu({ options, value, onChange, multi, placeholder, searchLabel = 'Search…', empty = 'Nothing matches.', label, allowNew }: Props) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null); const button = useRef<HTMLButtonElement>(null); const list = useRef<HTMLDivElement>(null); const uid = useId();
  const term = q.trim().toLowerCase();
  const shown = useMemo(() => {
    const found = options.filter(o => (o.label + ' ' + (o.hint || '')).toLowerCase().includes(term));
    return allowNew && term && !options.some(o => o.label.toLowerCase() === term) ? [...found, { id: q.trim(), label: 'Use “' + q.trim() + '”' }] : found;
  }, [options, term, q, allowNew]);
  const names = value.map(v => options.find(o => o.id === v)?.label || (allowNew ? v : '')).filter(Boolean);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away); window.addEventListener('blur', close); // blur: a click inside the calculator frame
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('blur', close); };
    function close() { if (document.activeElement?.tagName === 'IFRAME') setOpen(false); }
  }, [open]);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const show = () => { setQ(''); setAt(0); setOpen(o => !o); };
  const shut = () => { setOpen(false); button.current?.focus(); };
  function choose(id: string) {
    if (multi) onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
    else { onChange([id]); shut(); }
  }
  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); shut(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) setAt(i => (i + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[at]) choose(shown[at].id); }
    else if (e.key === 'Tab') setOpen(false);
  }
  return <div className={'pickmenu' + (open ? ' open' : '')} ref={root}>
    <button type="button" ref={button} className="pickmenu-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label + ': ' + (names.join(', ') || placeholder)} onClick={show}>
      <span className={names.length ? '' : 'muted'}>{names.join(', ') || placeholder}</span></button>
    {open && <div className="pickmenu-pop">
      <input type="search" autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={key} placeholder={searchLabel} role="combobox" aria-expanded="true" aria-controls={uid} aria-activedescendant={shown[at] ? uid + at : undefined} aria-label={searchLabel} autoComplete="off" />
      <div className="pickmenu-list" id={uid} role="listbox" aria-label={label} aria-multiselectable={multi || undefined} ref={list}>
        {shown.map((o, i) => { const on = value.includes(o.id); return <div key={o.id} id={uid + i} role="option" aria-selected={on} className={'pickmenu-row' + (on ? ' on' : '') + (i === at ? ' at' : '')} onClick={() => choose(o.id)} onPointerMove={() => setAt(i)}>
          <span>{o.label}{o.hint && <small>{o.hint}</small>}</span><i aria-hidden="true">{on ? '✓' : ''}</i></div>; })}
        {!shown.length && <p className="muted">{empty}</p>}
      </div>
      {multi && <button type="button" className="btn sm" onClick={shut}>Done</button>}
    </div>}
  </div>;
}
