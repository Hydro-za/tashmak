'use client';
import { useEffect, useState } from 'react';
export function toast(msg: string, kind: 'ok' | 'bad' = 'ok') { window.dispatchEvent(new CustomEvent('app-toast', { detail: { msg, kind } })); }
export default function ToastHost() {
  const [t, setT] = useState<{ msg: string; kind: string } | null>(null);
  useEffect(() => {
    let timer: any;
    // a toast means the action has ended, even when its button stays disabled (e.g. Add note once the box is empty again)
    const on = (e: any) => { setT(e.detail); document.querySelectorAll('button[aria-busy]').forEach(b => b.removeAttribute('aria-busy')); clearTimeout(timer); timer = setTimeout(() => setT(null), e.detail.kind === 'bad' ? 7000 : 2800); };
    window.addEventListener('app-toast', on); return () => { window.removeEventListener('app-toast', on); clearTimeout(timer); };
  }, []);
  // Spinner on the button you pressed while its action runs: a pressed button that turns disabled within a moment is busy.
  useEffect(() => {
    let last: Element | null = null, at = 0;
    const press = (e: Event) => { last = (e as SubmitEvent).submitter || (e.target as Element)?.closest?.('button') || last; at = Date.now(); };
    const mo = new MutationObserver(list => {
      for (const m of list) {
        const b = m.target as HTMLButtonElement;
        if (b.tagName !== 'BUTTON') continue;
        if (b.disabled && b === last && Date.now() - at < 1500) b.setAttribute('aria-busy', 'true');
        else if (!b.disabled) b.removeAttribute('aria-busy');
      }
    });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
    document.addEventListener('click', press, true); document.addEventListener('submit', press, true);
    return () => { mo.disconnect(); document.removeEventListener('click', press, true); document.removeEventListener('submit', press, true); };
  }, []);
  return t ? <div className={'toast ' + (t.kind === 'bad' ? 'bad' : '')} role="status">{t.msg}</div> : null;
}
