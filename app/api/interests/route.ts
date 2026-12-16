import { database } from '@/lib/db';
import { validateKeywords } from '@/lib/interests';
import { getSchool } from '@/lib/schools';

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'oai-authenticated-user-id',
    },
  });
function context(request: Request) {
  const school = getSchool(new URL(request.url).searchParams.get('school'));
  if (!school)
    return { error: json({ error: '지원하지 않는 학교입니다.' }, 400) };
  // Sites dispatch supplies this trusted identity; never accept it from JSON/query.
  const user = request.headers.get('oai-authenticated-user-id')?.trim();
  if (!user)
    return {
      error: json(
        { error: '로그인한 사용자만 관심 키워드를 저장할 수 있어요.' },
        401,
      ),
    };
  return { school, user };
}
export async function GET(request: Request) {
  const ctx = context(request);
  if (ctx.error) return ctx.error;
  try {
    const row = await database()
      .prepare(
        'SELECT keywords FROM interest_preferences WHERE user_id=? AND school_id=?',
      )
      .bind(ctx.user, ctx.school.id)
      .first<{ keywords: string }>();
    return json({
      schoolId: ctx.school.id,
      keywords: row ? validateKeywords(JSON.parse(row.keywords)) : [],
    });
  } catch {
    return json(
      { error: '관심 키워드를 불러오지 못했어요. 다시 시도해 주세요.' },
      503,
    );
  }
}
export async function PUT(request: Request) {
  const origin = request.headers.get('Origin');
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get('Sec-Fetch-Site') === 'cross-site'
  )
    return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const ctx = context(request);
  if (ctx.error) return ctx.error;
  if (!request.headers.get('Content-Type')?.startsWith('application/json'))
    return json({ error: '올바른 형식으로 요청해 주세요.' }, 415);
  let keywords: string[];
  try {
    // Bound streamed input as well as declared length; a keyword preference
    // never needs a large body in the shared Worker isolate.
    const reader = request.body?.getReader();
    let text = '',
      size = 0;
    const decoder = new TextDecoder();
    if (reader)
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.length;
          if (size > 4096)
            return json({ error: '입력 내용이 너무 길어요.' }, 413);
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } finally {
        await reader.cancel().catch(() => {});
      }
    if (text.length > 2000)
      return json({ error: '입력 내용이 너무 길어요.' }, 413);
    keywords = validateKeywords(JSON.parse(text)?.keywords);
  } catch (error) {
    return json(
      {
        error:
          error instanceof SyntaxError
            ? '입력 내용을 확인해 주세요.'
            : error instanceof Error
              ? error.message
              : '입력 내용을 확인해 주세요.',
      },
      400,
    );
  }
  try {
    await database()
      .prepare(
        `INSERT INTO interest_preferences (user_id,school_id,keywords,updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id,school_id) DO UPDATE SET keywords=excluded.keywords,updated_at=excluded.updated_at`,
      )
      .bind(
        ctx.user,
        ctx.school.id,
        JSON.stringify(keywords),
        new Date().toISOString(),
      )
      .run();
    return json({ schoolId: ctx.school.id, keywords });
  } catch {
    return json(
      {
        error: '저장하지 못했어요. 이전 설정은 유지됩니다. 다시 시도해 주세요.',
      },
      503,
    );
  }
}
