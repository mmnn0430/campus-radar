import { json, readJson, sameOrigin, viewer } from '@/lib/auth';
import { database } from '@/lib/db';

// Saved contests are keyed by series, so a saved forecast follows the contest
// when its official announcement appears.
export async function GET(request: Request) {
  const v = viewer(request);
  if (!v) return json({ error: '로그인하면 관심 대회를 저장할 수 있어요.' }, 401);
  const r = await database()
    .prepare('SELECT series_key AS seriesKey, title, created_at AS createdAt FROM saved_contests WHERE user_id=? ORDER BY created_at DESC')
    .bind(v.id)
    .all();
  return json({ saved: r.results });
}
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!v) return json({ error: '로그인하면 관심 대회를 저장할 수 있어요.' }, 401);
  let b: { seriesKey?: unknown; title?: unknown };
  try {
    b = await readJson(request, 2048);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '입력 내용을 확인해 주세요.' }, 400);
  }
  if (typeof b.seriesKey !== 'string' || !b.seriesKey || b.seriesKey.length > 300 || typeof b.title !== 'string')
    return json({ error: '저장할 대회를 확인해 주세요.' }, 400);
  const count = await database()
    .prepare('SELECT COUNT(*) AS n FROM saved_contests WHERE user_id=?')
    .bind(v.id)
    .first<{ n: number }>();
  if ((count?.n || 0) >= 100) return json({ error: '관심 대회는 100개까지 저장할 수 있어요.' }, 400);
  await database()
    .prepare('INSERT OR IGNORE INTO saved_contests (user_id,series_key,title,created_at) VALUES (?,?,?,?)')
    .bind(v.id, b.seriesKey, b.title.slice(0, 200), new Date().toISOString())
    .run();
  return json({ ok: true });
}
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!v) return json({ error: '로그인이 필요해요.' }, 401);
  const key = new URL(request.url).searchParams.get('seriesKey') || '';
  await database()
    .prepare('DELETE FROM saved_contests WHERE user_id=? AND series_key=?')
    .bind(v.id, key)
    .run();
  return json({ ok: true });
}
