'use client';
import { useEffect, useRef, useState } from 'react';

/** Shows every page of a PDF. Phones cannot show a PDF inside a page by themselves, so it is drawn here; the viewer loads only on this page. */
export default function PdfPages({ src, name }: { src: string; name: string }) {
  const box = useRef<HTMLDivElement>(null); const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    let gone = false, task: any;
    (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
      task = pdfjs.getDocument({ url: src }); const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages && !gone; n++) {
        const page = await pdf.getPage(n), wide = page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale: Math.min(3, Math.max(1.5, (box.current?.clientWidth || 800) * Math.min(window.devicePixelRatio || 1, 2.5) / wide)) });
        const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${name}, page ${n} of ${pdf.numPages}`);
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
        if (!gone) { box.current?.append(canvas); setState('ready'); }
      }
    })().catch(e => { if (!gone) { console.error('Could not show the PDF', e); setState('failed'); } });
    const el = box.current; return () => { gone = true; task?.destroy(); el?.replaceChildren(); };
  }, [src, name]);
  return <section className="pdf-pages"><div className="pdf-bar"><a className="btn" href={src} target="_blank" rel="noreferrer">Open PDF</a><a className="btn" href={src} download={name.replace(/\s+/g, '-') + '.pdf'}>Download</a></div>
    {state === 'loading' && <p className="muted" role="status">Loading the quote…</p>}{state === 'failed' && <p className="muted">The quote could not be shown here. Use Open PDF.</p>}<div ref={box} /></section>;
}
