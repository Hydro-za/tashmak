import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // /q/<secret> is a customer's quote link; the page checks the secret itself.
  // /api/cron/ is called by Vercel; the route checks its own secret.
  // Public authentication pages must not attempt a token refresh. A stale or
  // revoked Supabase refresh token can otherwise trigger repeated auth errors
  // while the user is simply trying to reach the login screen.
  if (path === '/login' || path === '/change-password' || path.startsWith('/auth/') || path.startsWith('/q/') || path.startsWith('/api/cron/')) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      }
    }
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const url = request.nextUrl.clone(); url.pathname = '/login'; url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|brand/|icon.png|apple-icon.png|manifest.webmanifest|robots.txt|select-menu\\.).*)'] };
