import { json, readJson, sameOrigin, viewer } from '@/lib/auth';
import { mailConfigured } from '@/lib/alerts';
import { database } from '@/lib/db';
import { siteEnv } from '@/lib/env';

const newToken = () =>
  [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function settings(userId: string, email: string | null) {
  const db = database();
  let row = await db
    .prepare('SELECT email, enabled, token, updated_at AS updatedAt FROM alert_settings WHERE user_id=?')
    .bind(userId)
    .first<{ email: string | null; enabled: number; token: string; updatedAt: string }>();
  if (!row) {
    row = { email, enabled: 0, token: newToken(), updatedAt: new Date().toISOString() };
    await db
      .prepare('INSERT OR IGNORE INTO alert_settings (user_id,email,enabled,token,updated_at) VALUES (?,?,?,?,?)')
      .bind(userId, row.email, 0, row.token, row.updatedAt)
      .run();
  }
  return row;
}
export async function GET(request: Request) {
  const url = new URL(request.url);
  // One-click unsubscribe from the email footer.
  const unsubscribe = url.searchParams.get('unsubscribe');
  if (unsubscribe) {
    if (!/^[a-f0-9]{32,64}$/.test(unsubscribe)) return new Response('잘못된 주소입니다.', { status: 400 });
    await database().prepare('UPDATE alert_settings SET enabled=0 WHERE token=?').bind(unsubscribe).run();
    return new Response('캠퍼스레이더 이메일 알림을 껐어요. 사이트에서 다시 켤 수 있어요.', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const v = viewer(request);
  if (!v) return json({ error: '로그인하면 알림을 설정할 수 있어요.' }, 401);
  const s = await settings(v.id, v.email);
  const log = await database()
    .prepare('SELECT series_key AS seriesKey, type, target_date AS targetDate, status, sent_at AS sentAt FROM alert_log WHERE user_id=? ORDER BY sent_at DESC LIMIT 20')
    .bind(v.id)
    .all();
  return json({
    email: s.email,
    enabled: !!s.enabled,
    calendarUrl: `${url.origin}/api/calendar?token=${s.token}`,
    mailConfigured: mailConfigured(siteEnv()),
    cronConfigured: !!siteEnv().CRON_SECRET,
    recent: log.results,
  });
}
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!v) return json({ error: '로그인하면 알림을 설정할 수 있어요.' }, 401);
  let b: { enabled?: unknown; email?: unknown };
  try {
    b = await readJson(request, 1024);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '입력 내용을 확인해 주세요.' }, 400);
  }
  const email = typeof b.email === 'string' ? b.email.trim() : v.email;
  if (b.enabled === true && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200))
    return json({ error: '알림을 받을 이메일 주소를 확인해 주세요.' }, 400);
  await settings(v.id, v.email);
  await database()
    .prepare('UPDATE alert_settings SET enabled=?, email=?, updated_at=? WHERE user_id=?')
    .bind(b.enabled === true ? 1 : 0, email, new Date().toISOString(), v.id)
    .run();
  return json({ ok: true, enabled: b.enabled === true, email });
}
