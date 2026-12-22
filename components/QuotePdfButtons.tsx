'use client';
import { buildQuotePdf } from '@/lib/quotePdf';
import { emailQuote } from '@/lib/actions';
import DocActions, { fallbackLogo } from './DocActions';

export default function QuotePdfButtons({ quote, business }: { quote: any; business: any }) {
  return <DocActions what="Quote" number={quote.number} make={async () => buildQuotePdf(quote, business?.logo ? business : { ...business, ...(await fallbackLogo()) })}
    send={['declined', 'cancelled'].includes(quote.status) ? undefined : (to, pdf) => emailQuote(quote.id, to, pdf)} defaultTo={quote.customers?.email || ''} />;
}
