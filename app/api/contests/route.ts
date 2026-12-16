import { isAdmin, json, readJson, sameOrigin, viewer } from '@/lib/auth';
import { validDate } from '@/lib/campus';
import { classifyNotice, displayTitle } from '@/lib/classify';
import { editionOf, restrictionOf, seriesKey, type Contest } from '@/lib/contests';
import { upsertContest } from '@/lib/contest-store';
import { database } from '@/lib/db';
import { siteEnv } from '@/lib/env';

type Body = {
  title?: unknown;
  organizer?: unknown;
  url?: unknown;
  applyUrl?: unknown;
  postedAt?: unknown;
  applyStart?: unknown;
  applyEnd?: unknown;
  eligibility?: unknown;
  official?: unknown;
  test?: unknown;
};
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const date = (v: unknown) => {
  const s = text(v, 10);
  if (s && !validDate(s)) throw new Error('날짜는 YYYY-MM-DD 형식으로 입력해 주세요.');
  return s;
};
const httpUrl = (v: unknown) => {
  const s = text(v, 1000);
  if (!s) return null;
  const u = new URL(s);
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password)
    throw new Error('원문 주소는 http(s) 주소만 입력할 수 있어요.');
  return u.toString();
};

// Administrators register official announcements that cannot be collected
// automatically: the organizer's original URL plus its application period.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!isAdmin(v, siteEnv()))
    return json({ error: '관리자만 공고를 등록할 수 있어요.' }, v ? 403 : 401);
  let c: Contest;
  try {
    const b = await readJson<Body>(request);
    const title = text(b.title, 200);
    const url = httpUrl(b.url);
    if (!title || title.length < 4 || !url)
      throw new Error('대회명과 원문 주소를 입력해 주세요.');
    const applyStart = date(b.applyStart),
      applyEnd = date(b.applyEnd);
    if (applyStart && applyEnd && applyEnd < applyStart)
      throw new Error('접수 마감일이 시작일보다 빠릅니다.');
    const organizer = text(b.organizer, 100);
    const eligibility = text(b.eligibility, 200);
    const cls = classifyNotice(title);
    c = {
      id: 'manual:' + url,
      source: 'manual',
      sourceName: '관리자 등록',
      externalId: url,
      rawTitle: title,
      title: displayTitle(title),
      seriesKey: seriesKey(title, organizer),
      edition: editionOf(title),
      organizer,
      eligibility,
      restriction: restrictionOf(`${title} ${eligibility || ''}`),
      fields: null,
      postedAt: date(b.postedAt),
      applyStart,
      applyEnd,
      url,
      applyUrl: httpUrl(b.applyUrl),
      official: b.official !== false,
      kind: '공모전·대회',
      reason: cls?.kind === '공모전·대회' ? cls.reason : '관리자 등록',
      test: b.test === true,
    };
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '입력 내용을 확인해 주세요.' }, 400);
  }
  try {
    await upsertContest(database(), c, new Date().toISOString(), {
      detail: true,
      createdBy: v!.email || v!.id,
    });
    return json({ ok: true, id: c.id }, 201);
  } catch {
    return json({ error: '저장하지 못했어요. 데이터베이스 마이그레이션을 확인해 주세요.' }, 503);
  }
}
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return json({ error: '허용되지 않은 요청입니다.' }, 403);
  const v = viewer(request);
  if (!isAdmin(v, siteEnv())) return json({ error: '관리자만 삭제할 수 있어요.' }, v ? 403 : 401);
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id.startsWith('manual:')) return json({ error: '직접 등록한 공고만 삭제할 수 있어요.' }, 400);
  const r = await database().prepare('DELETE FROM contests WHERE id=?').bind(id).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: '이미 삭제된 공고입니다.' }, 404);
}
