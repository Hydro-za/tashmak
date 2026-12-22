import { quoteByToken } from '@/lib/quote-link';
import { buildPdf } from '@/lib/quotePdf';
export const dynamic = 'force-dynamic';
/** The same PDF the office makes, built on the server so costs and margins never reach the customer's browser. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const found = await quoteByToken((await params).token);
  if (!found || found.state === 'draft') return new Response('This quote is not available.', { status: 404 });
  let business = found.business;
  if (!business.logo) {
    const r = await fetch(new URL('/brand/logo.png', request.url)).catch(() => null);
    if (r?.ok) business = { ...business, logo: 'data:image/png;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64') };
  }
  const doc = await buildPdf(found.quote, business);
  return new Response(doc.output('arraybuffer'), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Quote-${found.quote.number.replace(/[^A-Za-z0-9_.-]/g, '-')}.pdf"`, 'Cache-Control': 'private, no-store' } });
}
