import Logo from '@/components/Logo';
import PdfPages from '@/components/PdfPages';
import QuoteAnswer from '@/components/QuoteAnswer';
import { quoteByToken } from '@/lib/quote-link';
import { money, fmtDate } from '@/lib/labels';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your quote' };

const STATE: Record<string, [string, string]> = { accepted: ['ok', 'You accepted this quote. Thank you, we will be in touch.'], declined: ['info', 'You declined this quote. Contact us if you change your mind.'], expired: ['warn', 'This quote has expired. Contact us for a new one.'] };
/** What a customer sees from their quote link: the total, their answer, and the real PDF. No sign-in. */
export default async function CustomerQuote({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const found = await quoteByToken(token);
  if (!found || found.state === 'draft') return <main className="cq"><header><Logo width={190} /></header><section className="card"><h1>{found ? 'This quote is being updated' : 'This quote is not available'}</h1><p className="muted">{found ? 'Please open this link again a little later.' : 'The link may be old or incomplete. Please ask us for a new one.'}</p></section></main>;
  const { quote: q, business: b, state } = found, src = '/q/' + token + '/pdf';
  return <main className="cq">
    <header>{b.logo ? <span className="cq-logo"><img src={b.logo} alt={b.name || ''} /></span> : <Logo width={190} />}</header>
    <section className="card cq-top"><div><h1>Quote {q.number}</h1><p className="muted">For {q.customers?.name}{q.valid_until && <> · valid until {fmtDate(q.valid_until)}</>}</p></div><div className="cq-total">{money(q.totals?.total)}<small>{q.totals?.vatEnabled ? 'incl. VAT' : 'total'}</small></div>
      {STATE[state] ? <div className={'alert ' + STATE[state][0]}>{STATE[state][1]}</div> : <QuoteAnswer token={token} version={q.version} />}</section>
    <PdfPages key={q.version} src={src} name={'Quote ' + q.number} />
    {(b.phone || b.email) && <p className="muted cq-foot">Questions? {[b.name, b.phone, b.email].filter(Boolean).join(' · ')}</p>}
  </main>;
}
