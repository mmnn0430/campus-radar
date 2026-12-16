import { isAdmin, json, readJson, sameOrigin, viewer } from '@/lib/auth';
import { KINDS, type Kind } from '@/lib/classify';
import { database } from '@/lib/db';
import { siteEnv } from '@/lib/env';
import { noticeKey } from '@/lib/payload';

// Administrator corrections are keyed by the notice's normalized URL, so they
// survive every re-collection.
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!isAdmin(v, siteEnv()))
    return json({ error: '관리자만 분류를 수정할 수 있어요.' }, v ? 403 : 401);
  let b: { url?: unknown; title?: unknown; date?: unknown; kind?: unknown };
  try {
    b = await readJson(request);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '입력 내용을 확인해 주세요.' }, 400);
  }
  if (typeof b.title !== 'string' || typeof b.date !== 'string' || !KINDS.includes(b.kind as Kind))
    return json({ error: '공지와 분류를 확인해 주세요.' }, 400);
  const key = noticeKey({
    url: typeof b.url === 'string' && b.url ? b.url : null,
    title: b.title,
    date: b.date,
  });
  await database()
    .prepare(
      `INSERT INTO classification_overrides (notice_key,kind,title,updated_by,updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(notice_key) DO UPDATE SET kind=excluded.kind,updated_by=excluded.updated_by,updated_at=excluded.updated_at`,
    )
    .bind(key, b.kind, b.title.slice(0, 300), v!.email || v!.id, new Date().toISOString())
    .run();
  return json({ ok: true, key, kind: b.kind });
}
export async function GET(request: Request) {
  const v = viewer(request);
  if (!isAdmin(v, siteEnv())) return json({ error: '관리자만 볼 수 있어요.' }, v ? 403 : 401);
  const r = await database()
    .prepare('SELECT notice_key AS key, kind, title, updated_by AS updatedBy, updated_at AS updatedAt FROM classification_overrides ORDER BY updated_at DESC LIMIT 200')
    .all();
  return json({ overrides: r.results });
}
