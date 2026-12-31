import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as db from '../lib/db.ts';
import { collectAll, collectPeriods, collectSource } from '../lib/collect.ts';
import { forecastSeries } from '../lib/forecast.ts';
import { confirmedCalls, keyFor, majorKey, majorOf, MAJORS } from '../lib/majors.ts';
import { isInstitutionContest, orgKind } from '../lib/orgs.ts';
import { parseWevity, parseWevityPeriod } from '../lib/parse.ts';
import { applyMajors } from '../lib/setup.ts';
import { addDays, todayKst, validIso } from '../lib/text.ts';

const fx = (n: string) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8');

test('organizers: who runs a contest is told from the name', () => {
  const cases: [string | null, string | null][] = [
    ['병무청', 'national'], ['문화체육관광부, 한국콘텐츠진흥원', 'national'], ['국립어린이청소년도서관', 'national'], ['해군', 'national'],
    ['한국은행', 'public'], ['한국수자원공사', 'public'], ['KOICA (한국국제협력단)', 'public'], ['서민금융진흥원', 'public'], ['한국디자인진흥원', 'public'], ['한국표준과학연구원', 'public'], ['한국석유관리원', 'public'], ['한국장학재단', 'public'], ['농림수산식품교육문화정보원', 'public'], ['국민체육진흥공단', 'public'],
    // Names that sound official but are private groups.
    ['(사)한국녹색플랜연구원', 'assoc'], ['한국청년기업가정신재단', 'assoc'], ['환경재단', null], ['청년재단', null], ['삼성꿈장학재단', null], ['경기콘텐츠진흥원', 'local'], ['대구경북디자인진흥원', 'local'], ['서울올림픽기념국민체육진흥공단', 'public'],
    // An acronym before or after the name, and names that start with a place but serve the country.
    ['한국토지주택공사(LH)', 'public'], ['LH 한국토지주택공사', 'public'], ['NIA 한국지능정보사회진흥원', 'public'], ['SH서울주택도시공사', 'local'],
    ['인천국제공항공사', 'public'], ['인천관광공사', 'local'], ['국가유산진흥원', 'public'], ['대한적십자사', 'public'], ['KT문화재단', null],
    ['농업협동조합중앙회', 'assoc'], ['(사)한국건축가협회', 'assoc'], ['한국대학교육협의회', 'assoc'], ['대한건설단체총연합회', 'assoc'],
    ['영천시', 'local'], ['부천시청년청소년과', 'local'], ['충청북도교육청', 'local'], ['대전과학산업진흥원', 'local'], ['(재)대구전통시장진흥재단', 'local'], ['성남문화재단', 'local'], ['인천광역시', 'local'],
    ['국립창원대학교 DRIVE 부트캠프사업단', 'univ'], ['서울대학교', 'univ'],
    ['디아트원(TheArtOne)', null], ['코리안챔버오케스트라', null], ['삼성전자', null], ['아름다운재단', null], [null, null],
  ];
  for (const [name, kind] of cases) assert.equal(orgKind(name), kind, String(name));
});

test('institution contests: supporters, local government and school notices are left out', () => {
  const c = (title: string, organizer: string, schoolId: string | null = null) => isInstitutionContest({ title, organizer, schoolId });
  assert.ok(c('2026 건전한 낚시문화 콘텐츠 공모전', '해양수산부'));
  assert.ok(!c('2027년 병무청 제19기 청춘예찬기자단 모집', '병무청'));
  assert.ok(!c('부여군 청년정책 아이디어 공모전', '부여군'));
  assert.ok(!c('통화정책 경시대회 참가 안내', '한국은행', 'knu'));
});

test('listed contests: every record is dated, linked and matches its own contest', () => {
  assert.equal(new Set(MAJORS.map((m) => m.id)).size, MAJORS.length);
  for (const m of MAJORS) {
    assert.equal(majorOf(m.name), m, m.name);
    for (const c of m.past) {
      assert.equal(majorOf(c.title), m, c.title);
      assert.ok(validIso(c.end) && (!c.start || (validIso(c.start) && c.start <= c.end)), c.title);
      assert.match(c.url, /^https:\/\//);
    }
  }
  // Renamed over the years, still one contest.
  assert.equal(keyFor('2024년 통계데이터 활용대회', null), keyFor('[국가데이터처] 2026년 국가데이터 활용대회 참가 모집', null));
  assert.equal(majorOf('2025 공개SW 개발자대회')?.id, 'oss');
  // Look-alikes.
  assert.equal(majorOf('2026 KB 금융공모전'), null);
  assert.equal(majorOf('2026 D2B 디자인페어 참여기업 모집'), null);
  assert.equal(majorOf('2025 통계데이터 인공지능 활용대회'), null);
  assert.equal(keyFor('통화정책 경시대회 교내 설명회', 'knu').startsWith('major:'), false);
});

test('confirmed dates alone forecast the next call, and only where they support one', () => {
  const { forecasts, skipped } = forecastSeries(confirmedCalls(), '2026-12-31');
  const f = (id: string) => forecasts.find((x) => x.seriesKey === 'major:' + id);
  const bok = f('bok-policy')!;
  assert.equal(bok.title, '2027 통화정책 경시대회');
  assert.equal(bok.basis, 'posted');
  assert.ok(bok.opens);
  assert.equal(bok.start, '2027-05-19');
  assert.equal(bok.end, '2027-05-29');
  // Only deadlines are known: the forecast is about the deadline and says so.
  assert.equal(f('ftc-moot')!.basis, 'deadline');
  // Moved from May to November: no guess.
  assert.equal(f('kosac'), undefined);
  assert.ok(skipped.some((s) => s.seriesKey === 'major:kosac'));
  // One year of dates, or none: no guess.
  for (const id of ['oss', 'kosis', 'archi-award', 'open-data']) assert.equal(f(id), undefined, id);
});

test('a call known only by its deadline moves the forecast on to the next year', () => {
  const calls = confirmedCalls().filter((p) => p.seriesKey === 'major:bok-policy');
  const open = { ...calls[0], id: 1, title: '2027 통화정책 경시대회', applyStart: null, applyEnd: '2027-05-26' };
  assert.equal(forecastSeries(calls, '2027-05-20').forecasts[0].start, '2027-05-19');
  assert.equal(forecastSeries([...calls, open], '2027-05-20').forecasts[0].start, '2028-05-19');
});

test('wevity: calls that have not opened yet, and the application period on the notice', () => {
  const items = parseWevity(fx('wevity-list.html'), '2026-12-16');
  assert.deepEqual(items.map((i) => i.upcoming), [false, false, true, false]);
  assert.deepEqual(parseWevityPeriod(fx('wevity-detail.html')), {
    applyStart: '2027-02-22', applyEnd: '2027-02-26',
    homeUrl: 'https://www.nonghyup.com/introduce/research/researchPaperCompetition.do', prize: '3천만원~1천만원',
  });
  assert.equal(parseWevityPeriod('<p>점검 중</p>'), null);
  assert.equal(parseWevityPeriod('<ul class="cd-info-list"><li><span class="tit">홈페이지</span><a href="javascript:alert(1)">x</a></li></ul>')!.homeUrl, null);
});

const list = (over: object = {}) => ({
  name: '목록', kind: 'wevity' as const, url: 'https://www.wevity.com/?c=find&s=1&gub=3&cidx=6', category: 'contest' as const, schoolId: null, pageParam: 'gp', pages: 12, ...over,
});
const row = (sourceId: number | null, ix: number, title: string, over: Partial<db.NewPosting> = {}): db.NewPosting => ({
  sourceId, sourceName: '목록', schoolId: null, title, url: `https://www.wevity.com/?c=find&s=1&gub=1&gbn=view&ix=${ix}`, category: 'contest',
  seriesKey: keyFor(title, null), postedAt: null, applyStart: null, applyEnd: null, organizer: null, followUp: false, manual: false, ...over,
});

test('one contest on two lists is one row; a personal board keeps its own', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  const b = await db.addSource(list({ url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list' }));
  assert.equal(await db.upsertPostings([row(a, 1, '바다 사진 공모전', { applyEnd: '2027-01-10', upcoming: true })]), 1);
  assert.equal(await db.upsertPostings([row(b, 1, '바다 사진 공모전 (연장)', { applyEnd: '2027-01-20' }), row(b, 2, '숲 영상 공모전')]), 1);
  const all = await db.listPostings();
  assert.equal(all.length, 2);
  const sea = all.find((p) => p.url.endsWith('ix=1'))!;
  assert.deepEqual([sea.title, sea.applyEnd, sea.upcoming], ['바다 사진 공모전 (연장)', '2027-01-20', false]);

  const mine = await db.addPersonalSource('me', list({ url: 'https://www.wevity.com/?c=find&s=1&gub=2' }));
  await db.upsertPostings([row(mine.id, 9, '나만 보는 공모전')]);
  await db.upsertPostings([row(a, 9, '나만 보는 공모전')]);
  assert.ok((await db.listPostings()).some((p) => p.url.endsWith('ix=9')), 'the shared list has its own row');
});

test('pages load open calls, yearly notices and listed contests; the rest answers searches', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  await db.upsertPostings([
    row(a, 1, '2027 접수 중 공모전', { applyEnd: '2027-01-10' }),
    row(a, 2, '제3회 해마다 공모전', { applyEnd: '2025-06-01' }), row(a, 3, '제4회 해마다 공모전', { applyEnd: '2026-06-03' }),
    row(a, 4, '한 번뿐인 100% 사진전 공모', { applyEnd: '2026-02-01', organizer: '산림청' }),
    row(a, 5, '2026 오픈소스 개발자대회', { applyEnd: '2026-07-17' }),
  ]);
  const ix = (ps: db.Posting[]) => ps.map((p) => Number(p.url.match(/ix=(\d+)/)![1])).sort();
  assert.deepEqual(ix(await db.listCurrent(null, '2026-12-31', 'major:')), [1, 2, 3, 5]);
  assert.equal(await db.countShared(null), 5);
  assert.deepEqual(ix(await db.searchShared(null, ['산림청', '사진'])), [4]);
  assert.deepEqual(ix(await db.searchShared(null, ['100%'])), [4]);
  assert.deepEqual(ix(await db.searchShared(null, ['%'])), [4], '% is a letter here, not a wildcard');
});

test('when the contest list changes, stored notices and what people saved move along', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  await db.upsertPostings([{ ...row(a, 1, '2026 통화정책 경시대회 참가 안내'), seriesKey: '통화정책 경시대회 참가' }]);
  await db.save('me', { seriesKey: '통화정책 경시대회 참가', schoolId: null, title: '2026 통화정책 경시대회', url: 'https://x' });
  await db.save('me', { seriesKey: '바다 사진 공모전', schoolId: null, title: '바다 사진 공모전', url: 'https://x' });
  await db.setMark('me', '금융감독원 금융공모전', 'hide');
  await applyMajors();
  assert.equal((await db.listPostings())[0].seriesKey, 'major:bok-policy');
  assert.deepEqual((await db.savedFor('me')).map((s) => s.seriesKey).sort(), ['major:bok-policy', '바다사진공모전']);
  assert.deepEqual([...(await db.marksFor('me')).keys()], ['major:fss-contest']);
});

test('keys stored with spaces move to keys without them, for schools too, and nothing a person wrote is lost', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  const knu = await db.addSource(list({ kind: 'html', url: 'https://board.knu.ac.kr/list', schoolId: 'knu', category: 'scholarship' }));
  await db.upsertPostings([
    { ...row(a, 1, '2025 차세대 반도체 경진대회'), seriesKey: '차세대 반도체 경진대회' },
    { ...row(a, 2, '2026 차세대반도체 경진대회'), seriesKey: '차세대반도체 경진대회' },
    { ...row(knu, 3, '2026학년도 교내 장학생 선발'), url: 'https://board.knu.ac.kr/3', schoolId: 'knu', seriesKey: '교내 장학생 선발' },
  ]);
  const item = (seriesKey: string, schoolId: string | null = null) => ({ seriesKey, schoolId, title: seriesKey, url: 'https://x' });
  await db.save('school', item('교내 장학생 선발', 'knu'));
  await db.save('plain', item('차세대 반도체 경진대회'));
  await db.save('plain', item('차세대반도체 경진대회'));
  for (const k of ['차세대 반도체 경진대회', '차세대반도체 경진대회']) {
    await db.save('writer', item(k));
    await db.updateSaved('writer', k, null, { status: 'preparing', memo: `${k} 메모`, due: null });
  }
  await db.setMark('me', '숲 영상 공모전', 'hide');
  await applyMajors();
  assert.deepEqual((await db.listPostings({ schoolId: 'knu' })).map((p) => p.seriesKey).sort(), ['교내장학생선발', '차세대반도체경진대회', '차세대반도체경진대회']);
  assert.deepEqual((await db.savedFor('school')).map((s) => [s.seriesKey, s.schoolId]), [['교내장학생선발', 'knu']]);
  assert.deepEqual((await db.savedFor('plain')).map((s) => s.seriesKey), ['차세대반도체경진대회']);
  assert.deepEqual((await db.savedFor('writer')).map((s) => s.memo).sort(), ['차세대 반도체 경진대회 메모', '차세대반도체 경진대회 메모']);
  assert.deepEqual([...(await db.marksFor('me')).keys()], ['숲영상공모전']);
});

/** A fake Wevity: page n of each list, and a notice page per contest. */
function site(pages: (list: string, page: number) => { ix: number; title: string; org: string; end: string; future?: boolean }[]) {
  const asked: string[] = [];
  const today = todayKst();
  const days = (iso: string) => Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
  const fetcher = async (url: string) => {
    if (url.endsWith('/robots.txt')) return 'User-agent: *\nAllow:/';
    const u = new URL(url);
    if (u.searchParams.get('gbn') === 'view') {
      asked.push('공고 ' + u.searchParams.get('ix'));
      return fx('wevity-detail.html');
    }
    const name = `${u.searchParams.get('cidx') ?? '전체'}${u.searchParams.get('mode') === 'end' ? ' 마감' : ''}`;
    const page = Number(u.searchParams.get('gp') ?? 1);
    asked.push(`${name} ${page}`);
    return `<ul class="list">${pages(name, page).map((r) => {
      const n = days(r.end);
      return `<li><div class="tit"><a href="?gbn=view&ix=${r.ix}">${r.title}</a></div><div class="organ">${r.org}</div><div class="day">D${n >= 0 ? '-' : '+'}${Math.abs(n)}<span class="dday ${n < 0 ? 'end' : r.future ? 'future' : 'ing'}">x</span></div></li>`;
    }).join('')}</ul>`;
  };
  return { fetcher, asked };
}

test('an open list is read until its calls are over, every time', async () => {
  await db.resetDb();
  const today = todayKst();
  const id = await db.addSource(list());
  const s = site((_, page) => [{ ix: page, title: `${page}번째 공모전`, org: '산림청', end: addDays(today, page < 3 ? 10 : -10) }]);
  const r = await collectSource((await db.getSource(id))!, s.fetcher);
  assert.ok(r.ok, r.status);
  assert.deepEqual(s.asked, ['6 1', '6 2', '6 3']);
  assert.equal((await db.getSource(id))!.historyDone, true);
});

test('one round reads institution lists first, then open periods, then their past', async () => {
  await db.resetDb();
  const today = todayKst();
  await db.addSource(list({ name: '전체', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list' }));
  await db.addSource(list({ name: '정부 마감', url: 'https://www.wevity.com/?c=find&s=1&gub=3&cidx=6&mode=end', pages: 1500 }));
  await db.addSource(list({ name: '정부' }));
  const s = site((name, page) => name.endsWith('마감')
    ? page <= 5 ? [{ ix: 100 + page, title: `지난 공모전 ${'가나다라마'[page - 1]}`, org: '산림청', end: addDays(today, -30 * page) }] : []
    : page === 1 ? [
      { ix: 1, title: '산림 영상 공모전', org: '산림청', end: addDays(today, 20) },
      { ix: 2, title: '우리 군 사진 공모전', org: '부여군', end: addDays(today, 5) },
    ] : [{ ix: 50, title: '끝난 공모전', org: '산림청', end: addDays(today, -3) }]);
  const results = await collectAll({ scheduled: true, budgetMs: 60_000, fetcher: s.fetcher });
  assert.ok(results.every((r) => r.ok), JSON.stringify(results));
  const at = (x: string) => s.asked.indexOf(x);
  assert.ok(at('6 1') < at('전체 1') && at('6 마감 1') < at('전체 1'), s.asked.join(', '));
  assert.ok(at('전체 1') < at('공고 1') && at('공고 1') < at('6 마감 4'), s.asked.join(', '));
  assert.equal(at('공고 2'), -1, 'a county contest is not opened');
  assert.deepEqual(s.asked.filter((x) => x.startsWith('6 마감')), ['6 마감 1', '6 마감 2', '6 마감 3', '6 마감 4', '6 마감 5', '6 마감 6', '6 마감 7']);
  const p = (await db.listPostings()).find((x) => x.url.endsWith('ix=1'))!;
  assert.deepEqual([p.applyStart, p.prize], ['2027-02-22', '3천만원~1천만원']);

  // Nothing is due and nothing is left to read: the job can stop calling.
  const again = site(() => []);
  assert.deepEqual(await collectAll({ scheduled: true, budgetMs: 60_000, fetcher: again.fetcher }), []);
  assert.deepEqual(again.asked, []);
});

test('an unknown notice page is left for later instead of being marked as read', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  await db.upsertPostings([row(a, 1, '산림 영상 공모전', { applyEnd: addDays(todayKst(), 9), organizer: '산림청' })]);
  const r = await collectPeriods('open', async (u) => (u.endsWith('robots.txt') ? '' : '<p>점검 중</p>'));
  assert.equal(r!.found, 0);
  assert.equal((await db.withoutPeriod('open', todayKst())).length, 1);
});

test('yearly contests are opened for their period whoever runs them; one-off private ones are not', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  const today = todayKst();
  await db.upsertPostings([
    row(a, 1, '제3회 커피 사진 공모전', { applyEnd: addDays(today, -400), organizer: '커피회사' }),
    row(a, 2, '제4회 커피 사진 공모전', { applyEnd: addDays(today, 5), organizer: '커피회사' }), // open again now
    row(a, 3, '제1회 산림 영상 공모전', { applyEnd: addDays(today, -500), organizer: '산림청' }),
    row(a, 4, '제2회 산림 영상 공모전', { applyEnd: addDays(today, -130), organizer: '산림청' }),
    row(a, 5, '한 번뿐인 라면 공모전', { applyEnd: addDays(today, -20), organizer: '라면회사' }),
    row(a, 6, '한 번뿐인 과자 공모전', { applyEnd: addDays(today, 9), organizer: '과자회사' }),
    row(a, 7, '커피 사진 공모전 수상자 발표', { applyEnd: addDays(today, -300), organizer: '커피회사', followUp: true }),
  ]);
  const s = site(() => []);
  assert.equal(await collectPeriods('open', s.fetcher), null);
  assert.ok((await collectPeriods('repeating', s.fetcher))!.ok);
  assert.deepEqual(s.asked.splice(0), ['공고 4', '공고 3']);
  assert.ok((await collectPeriods('others', s.fetcher))!.ok);
  assert.deepEqual(s.asked, ['공고 2', '공고 1']);
  const kept = (n: number, ps: db.Posting[]) => { const p = ps.find((x) => x.url.endsWith(`ix=${n}`))!; return [p.applyStart, p.prize, !!p.homeUrl]; };
  const all = await db.listPostings();
  assert.deepEqual(kept(4, all), ['2027-02-22', '3천만원~1천만원', true]);
  assert.deepEqual(kept(2, all), ['2027-02-22', null, false], 'only the dates are kept for private contests');
  for (const which of ['repeating', 'others'] as const) assert.equal(await collectPeriods(which, s.fetcher), null, 'each page is opened once');
});

test('a preview site, which shares the live database, leaves its keys alone', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  await db.upsertPostings([{ ...row(a, 1, '2026 숲 영상 공모전'), seriesKey: '숲 영상 공모전' }]);
  const before = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = 'preview';
    await applyMajors();
    assert.equal((await db.listPostings())[0].seriesKey, '숲 영상 공모전');
    process.env.VERCEL_ENV = 'production';
    await applyMajors();
    assert.equal((await db.listPostings())[0].seriesKey, '숲영상공모전');
  } finally {
    if (before === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = before;
  }
});

test('a yearly contest stays one while only some of its years have an opening date (cases seen in real notices)', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  await db.upsertPostings([
    row(a, 1, '제4회 대한민국 학생미술대전', { applyEnd: '2025-05-30' }),
    row(a, 2, '제5회 대한민국 학생미술대전', { applyStart: '2026-01-20', applyEnd: '2026-04-30' }), // 235 days after last year's closing day
    row(a, 3, '2026 한 번뿐인 그림 공모전', { applyStart: '2026-03-01', applyEnd: '2026-05-01' }),
  ]);
  const ix = (ps: db.Posting[]) => ps.map((p) => Number(p.url.match(/ix=(\d+)/)![1])).sort();
  assert.deepEqual(ix(await db.listCurrent(null, '2026-12-31')), [1, 2]);
  assert.ok(ix(await db.withoutPeriod('repeating', '2026-12-31')).includes(1));
  assert.equal(forecastSeries(await db.listCurrent(null, '2026-12-31'), '2026-12-31').forecasts.length, 1);
});

test('the past of every list is read before the notices of private yearly contests are opened', async () => {
  await db.resetDb();
  const today = todayKst();
  await db.addSource(list({ name: '전체 마감', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list&mode=end', pages: 1500 }));
  const s = site((_, page) => page === 1 ? [
    { ix: 1, title: '제4회 커피 사진 공모전', org: '커피회사', end: addDays(today, -30) },
    { ix: 2, title: '제3회 커피 사진 공모전', org: '커피회사', end: addDays(today, -395) },
  ] : []);
  // The older notice's page cannot be read: it is tried once more, not over and over.
  const fetcher = async (u: string) => { const body = await s.fetcher(u); return /ix=2$/.test(u) ? '<p>점검 중</p>' : body; };
  const results = await collectAll({ scheduled: true, budgetMs: 18_000, fetcher });
  assert.ok(results.every((r) => r.ok), JSON.stringify(results));
  assert.deepEqual(s.asked, ['전체 마감 1', '전체 마감 2', '전체 마감 4', '전체 마감 5', '공고 1', '공고 2', '공고 2']);
});

test('removed notices are not asked for again and do not hold up the ones behind them', async () => {
  await db.resetDb();
  const a = await db.addSource(list());
  const today = todayKst();
  await db.upsertPostings([1, 2, 3, 4].map((n) => row(a, n, `제${5 - n}회 나무 사진 공모전`, { applyEnd: addDays(today, -365 * n), organizer: '산림청' })));
  const s = site(() => []);
  const removed = "<script>alert('이미 삭제된 데이터입니다.\\n다시 시도하시기 바랍니다.')</script>";
  const r = await collectPeriods('repeating', async (u) => (/ix=[123]$/.test(u) ? removed : s.fetcher(u)));
  assert.deepEqual([r!.ok, r!.status], [true, '성공: 4건 중 1건의 접수 기간 확인']);
  assert.equal((await db.withoutPeriod('repeating', today)).length, 0);
});

test('keys never collide with ordinary series', () => {
  for (const m of MAJORS) assert.match(majorKey(m), /^major:[a-z0-9-]+$/);
});

test('contests about advertising are not taken for ads', async () => {
  const { noiseReason } = await import('../lib/relevance.ts');
  for (const t of ['2026 대한민국 대학생 광고대회(KOSAC)', '제8회 대학생 광고 공모전', '공익광고제 출품작 모집', '대학생 광고 아이디어 챌린지']) assert.equal(noiseReason(t, 'contest'), null, t);
  for (const t of ['광고 문의 받습니다', '포토샵 수강생 모집 광고']) assert.equal(noiseReason(t, 'contest'), '광고·홍보', t);
});

test('a database from before this version gets the new columns, also when two instances start at once', async () => {
  const { createClient } = await import('@libsql/client');
  const { mkdtempSync } = await import('node:fs');
  const file = 'file:' + mkdtempSync('/tmp/cr-') + '/old.db';
  const old = createClient({ url: file });
  await old.executeMultiple(`create table sources (id integer primary key, name text not null, kind text not null, url text not null, category text not null, school_id text,
      page_param text, pages integer not null default 1, enabled integer not null default 1, last_run_at text, last_status text, last_count integer, unique (url, school_id));
    create table postings (id integer primary key, source_id integer, source_name text not null, school_id text, title text not null, url text not null, category text not null,
      series_key text not null, posted_at text, apply_start text, apply_end text, organizer text, follow_up integer not null default 0, manual integer not null default 0,
      created_at text not null default (datetime('now')), unique (source_id, url, title));
    insert into postings (source_name, title, url, category, series_key) values ('s', '지난 공고', 'https://x/1', 'contest', '지난 공고');`);
  await db.init(old);
  await db.init(old);
  const r = (await old.execute('select upcoming, home_url, prize, detail_at, title from postings')).rows[0];
  assert.deepEqual([r.upcoming, r.home_url, r.prize, r.detail_at, r.title], [0, null, null, null, '지난 공고']);
  old.close();
});
