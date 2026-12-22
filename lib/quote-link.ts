import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadQuote } from '@/lib/quotes';
import { todaySA } from '@/lib/labels';

/** The quote behind a customer link. The secret in the link is the only key, so everything the customer may see is decided here. */
export async function quoteByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const sb = createAdminClient();
  const { data: link, error } = await sb.from('quote_links').select('quote_id').eq('token', token).maybeSingle();
  if (error) throw new Error('Could not open this quote link: ' + error.message);
  const quote = link && await loadQuote(sb, link.quote_id);
  if (!quote || quote.archived_at || quote.status === 'cancelled') return null;
  const { data: setting, error: setError } = await sb.from('system_settings').select('value').eq('key', 'business').maybeSingle();
  if (setError) throw new Error('Could not open this quote link: ' + setError.message);
  const state = quote.status === 'converted' ? 'accepted' : quote.status === 'sent' && quote.valid_until && quote.valid_until < todaySA() ? 'expired' : quote.status as 'draft' | 'sent' | 'accepted' | 'declined';
  return { quote, business: (setting?.value || {}) as any, state };
}
