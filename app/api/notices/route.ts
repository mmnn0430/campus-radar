import { todayKST } from '@/lib/campus';
import { defaultsForSchool, supportedBoard, type Source } from '@/lib/boards';
import { database } from '@/lib/db';
import { buildPayload } from '@/lib/payload';
import { getSchool, sourcesForSchool, type SchoolId } from '@/lib/schools';
type Payload = Awaited<ReturnType<typeof buildPayload>>;
const cache = new Map<
  SchoolId,
  { key: string; value: Payload; expires: number }
>();
const pending = new Map<string, Promise<Payload>>();
export async function GET(request: Request) {
  const school = getSchool(new URL(request.url).searchParams.get('school'));
  if (!school)
    return Response.json(
      { error: '지원하지 않는 학교입니다.' },
      { status: 400 },
    );
  let custom: Source[] = [],
    unsupported: { id: number; name: string; url: string }[] = [],
    settingsError = false;
  try {
    const result = await database()
      .prepare('SELECT id,name,url FROM board_sources ORDER BY id')
      .all<{ id: number; name: string; url: string }>();
    const own = sourcesForSchool(result.results, school.id);
    custom = own
      .filter((x) => supportedBoard(x.url, school.id))
      .map((x) => ({ ...x, custom: true, pages: [1, 2, 3, 5, 10, 20] }));
    unsupported = own.filter((x) => !supportedBoard(x.url, school.id));
  } catch {
    settingsError = true;
  }
  const sources = [...defaultsForSchool(school.id), ...custom],
    key = school.id + todayKST() + JSON.stringify(sources);
  const force = new URL(request.url).searchParams.get('refresh') === '1';
  let result: Payload;
  const cached = cache.get(school.id);
  if (!force && cached?.key === key && cached.expires > Date.now())
    result = cached.value;
  else {
    let task = pending.get(key);
    if (!task) {
      let db = null;
      try {
        db = database();
      } catch {
        /* No database binding: boards only. */
      }
      // "새로 확인" also refreshes external contest listings (still at most
      // once per hour, see shouldCollect in the cron route).
      task = buildPayload(db, sources, { force: false });
      pending.set(key, task);
    }
    try {
      result = await task;
      if (
        result.sources.some(
          (s) => s.status === 'connected' || s.status === 'partial',
        )
      )
        cache.set(school.id, {
          key,
          value: result,
          expires: Date.now() + 5 * 60000,
        });
    } finally {
      pending.delete(key);
    }
  }
  const ok = result.sources.some(
    (s) => s.status === 'connected' || s.status === 'partial',
  );
  return Response.json(
    {
      ...result,
      schoolId: school.id,
      sources: [
        ...result.sources,
        ...unsupported.map((s) => ({
          ...s,
          custom: true,
          status: 'unsupported',
          count: 0,
          pages: 0,
          succeeded: 0,
          earliest: null,
          latest: null,
        })),
      ],
      settingsError,
      error: ok
        ? null
        : '공개 게시판에서 공지 목록을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.',
    },
    // External contest listings still answer when the school boards fail.
    { status: ok || result.contestCards.length ? 200 : 502, headers: { 'Cache-Control': 'no-store' } },
  );
}
