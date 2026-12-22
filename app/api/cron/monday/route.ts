import { sendMondayEmail } from '@/lib/mondayEmail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Called by the schedule in vercel.json: Monday 05:00 UTC, which is 07:00 in South Africa. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) return new Response('Unauthorized', { status: 401 });
  return Response.json({ result: await sendMondayEmail() });
}
