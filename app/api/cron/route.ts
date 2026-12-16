import { runAlerts } from '@/lib/alert-runner';
import { storedCards } from '@/lib/contest-cards';
import { collectWevity, shouldCollect } from '@/lib/contest-store';
import { database } from '@/lib/db';
import { siteEnv } from '@/lib/env';

// Called by a scheduled task (Sites Automations or any HTTPS scheduler):
//   POST /api/cron   Authorization: Bearer <CRON_SECRET>
// Collects external contests (at most once an hour) and sends due alerts.
export async function POST(request: Request) {
  const env = siteEnv();
  const auth = request.headers.get('Authorization') || '';
  if (!env.CRON_SECRET || auth !== `Bearer ${env.CRON_SECRET}`)
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  const db = database();
  const url = new URL(request.url);
  const collected =
    url.searchParams.get('collect') !== '0' && (await shouldCollect(db, 1))
      ? await collectWevity(db, undefined, { pause: 1000, maxRequests: 45, backfillPages: 15 })
      : null;
  const { cards, firstSeen } = await storedCards(db);
  const alerts =
    url.searchParams.get('alerts') === '0'
      ? null
      : await runAlerts(db, env, cards, firstSeen, new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), url.origin);
  return Response.json({ collected, alerts }, { headers: { 'Cache-Control': 'no-store' } });
}
