import { viewer } from '@/lib/auth';
import { calendarEvents } from '@/lib/alerts';
import { storedCards } from '@/lib/contest-cards';
import { database } from '@/lib/db';
import { buildCalendar } from '@/lib/ics';

// Downloads saved contests as .ics. Signed-in users download directly; the
// personal token URL lets calendar apps subscribe without a browser session.
export async function GET(request: Request) {
  const db = database();
  const token = new URL(request.url).searchParams.get('token');
  let user = viewer(request)?.id || null;
  if (!user && token && /^[a-f0-9]{32,64}$/.test(token))
    user =
      (
        await db
          .prepare('SELECT user_id FROM alert_settings WHERE token=?')
          .bind(token)
          .first<{ user_id: string }>()
      )?.user_id || null;
  if (!user)
    return new Response('로그인하거나 개인 캘린더 주소를 사용해 주세요.', { status: 401 });
  const saved = new Set(
    (
      await db
        .prepare('SELECT series_key FROM saved_contests WHERE user_id=?')
        .bind(user)
        .all<{ series_key: string }>()
    ).results.map((r) => r.series_key),
  );
  const { cards } = await storedCards(db);
  const body = buildCalendar(calendarEvents(cards.filter((c) => saved.has(c.seriesKey))));
  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="campus-radar.ics"',
      'Cache-Control': 'private, no-store',
    },
  });
}
