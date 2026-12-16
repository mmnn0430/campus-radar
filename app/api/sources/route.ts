import { database } from '@/lib/db';
import { defaultsForSchool, fetchHtml, supportedBoard } from '@/lib/boards';
import { normalizeUrl, parseNotices } from '@/lib/campus';
import { getSchool, sourcesForSchool } from '@/lib/schools';
import { isAdmin, viewer } from '@/lib/auth';
import { siteEnv } from '@/lib/env';
// Board management changes what everyone sees, so only administrators may
// add or remove boards.
function denied(request: Request) {
  const v = viewer(request);
  if (isAdmin(v, siteEnv())) return null;
  return json(
    { error: v ? '관리자만 게시판을 바꿀 수 있어요.' : '로그인이 필요해요.' },
    v ? 403 : 401,
  );
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function sameOrigin(request: Request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}
export async function GET(request: Request) {
  const school = getSchool(new URL(request.url).searchParams.get('school'));
  if (!school) return json({ error: '지원하지 않는 학교입니다.' }, 400);
  try {
    const r = await database()
      .prepare(
        'SELECT id,name,url,created_at AS createdAt FROM board_sources ORDER BY id DESC',
      )
      .all<{ id: number; name: string; url: string; createdAt: string }>();
    return json({
      schoolId: school.id,
      sources: sourcesForSchool(r.results, school.id),
    });
  } catch {
    return json({ error: '게시판 설정을 불러오지 못했습니다.' }, 503);
  }
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const deny = denied(request);
  if (deny) return deny;
  const school = getSchool(new URL(request.url).searchParams.get('school'));
  if (!school) return json({ error: '지원하지 않는 학교입니다.' }, 400);
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    url?: unknown;
  } | null;
  if (!body || typeof body.name !== 'string' || typeof body.url !== 'string')
    return json({ error: '게시판 이름과 주소를 입력해 주세요.' }, 400);
  const name = body.name.trim(),
    value = body.url.trim();
  if (
    name.length < 2 ||
    name.length > 50 ||
    value.length > 1000 ||
    !supportedBoard(value, school.id)
  )
    return json(
      {
        error: `${school.boardHelp}만 지원합니다. 다른 학교·로그인 페이지·게시글 상세 주소는 추가할 수 없습니다.`,
      },
      400,
    );
  const url = normalizeUrl(value);
  try {
    const existing = await database()
      .prepare('SELECT url FROM board_sources')
      .all<{ url: string }>();
    if (
      [...defaultsForSchool(school.id), ...existing.results].some(
        (s) => normalizeUrl(s.url) === url,
      )
    )
      return json({ error: '이미 연결된 게시판입니다.' }, 409);
    if (sourcesForSchool(existing.results, school.id).length >= 8)
      return json(
        { error: '추가 게시판은 최대 8개까지 연결할 수 있습니다.' },
        400,
      );
    try {
      const r = await fetchHtml(url);
      if (
        !supportedBoard(r.url, school.id) ||
        !parseNotices(r.html, name, r.url).datedRows
      )
        return json(
          {
            error:
              '공지 목록을 확인하지 못했습니다. 로그인 필요 여부와 목록 주소를 확인해 주세요.',
          },
          400,
        );
    } catch {
      return json(
        {
          error: '학교 게시판이 응답하지 않습니다. 잠시 후 다시 시도해 주세요.',
        },
        400,
      );
    }
    const result = await database()
      .prepare('INSERT INTO board_sources (name,url,created_at) VALUES (?,?,?)')
      .bind(name, url, new Date().toISOString())
      .run();
    return json({ id: result.meta.last_row_id, name, url }, 201);
  } catch (error) {
    return json(
      {
        error: String(error).includes('UNIQUE')
          ? '이미 연결된 게시판입니다.'
          : '설정을 저장하지 못했습니다. 다시 시도해 주세요.',
      },
      String(error).includes('UNIQUE') ? 409 : 503,
    );
  }
}
export async function DELETE(request: Request) {
  if (!sameOrigin(request))
    return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const deny = denied(request);
  if (deny) return deny;
  const school = getSchool(new URL(request.url).searchParams.get('school'));
  if (!school) return json({ error: '지원하지 않는 학교입니다.' }, 400);
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id < 1)
    return json({ error: '잘못된 게시판 번호입니다.' }, 400);
  try {
    const existing = await database()
      .prepare('SELECT id,url FROM board_sources WHERE id=?')
      .bind(id)
      .first<{ id: number; url: string }>();
    if (!existing || !sourcesForSchool([existing], school.id).length)
      return json({ error: '선택한 학교의 게시판을 찾을 수 없습니다.' }, 404);
    const result = await database()
      .prepare('DELETE FROM board_sources WHERE id=? AND url=?')
      .bind(id, existing.url)
      .run();
    return result.meta.changes
      ? json({ ok: true })
      : json({ error: '이미 삭제된 게시판입니다.' }, 404);
  } catch {
    return json({ error: '게시판을 삭제하지 못했습니다.' }, 503);
  }
}
