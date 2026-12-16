import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    return next(/^\.\/[\w-]+$/.test(specifier) && context.parentURL?.includes('/lib/') ? specifier + '.ts' : specifier, context);
  },
});
const { classifyNotice, displayTitle, titleStatus, oneOff } = await import('../lib/classify.ts');
const C = await import('../lib/contests.ts');
const { analyzeContests, mergeCycle } = await import('../lib/contest-forecast.ts');
const { dateWindow } = await import('../lib/forecast.ts');
const { buildCalendar } = await import('../lib/ics.ts');
const { calendarEvents, dueAlerts } = await import('../lib/alerts.ts');
const { runAlerts } = await import('../lib/alert-runner.ts');
const { collectWevity, loadContests, upsertContest } = await import('../lib/contest-store.ts');
const { memoryD1 } = await import('./d1-memory.mjs');
const ICAL = (await import('ical.js')).default;
const fixture = (f) => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');

test('reviewed notices get the categories the user asked for', () => {
  const cases = {
    '[PBL기반반도체특성화프로젝트] 2026-1학기 나현수 교수 추가 팀선발 공모전 공지': '교내 선발',
    '제5회 PBL기반 반도체 프로젝트 경진대회 상금 신청 안내 (2026)': '결과·안내',
    '[영남문화연구원] 제12회 《영호남의 대화》 공동학술대회 「로컬리티와 상생」 개최 안내': '학술행사',
    '[이현열 교수] MRI 실험 참가자 모집 (마감)': '연구 참여',
    '[대회 안내] DEEPX NPU Physical AI Challenge 2027 참가팀 모집': '공모전·대회',
    '2026 KNU 다양성 쇼츠 영상 공모전 수상자 공고': '결과·안내',
    '[교수학습센터]제20회 별빛수기 공모전(다시 듣고 싶은 수업 에세이/숏폼 공모전) 안내': '공모전·대회',
    '경북대 체육대회 개최 안내': '검토 필요',
    '2026. 1학기 농어촌희망재단 청년창업농장학생 선발 안내': '장학금',
  };
  for (const [title, kind] of Object.entries(cases))
    assert.equal(classifyNotice(title)?.kind, kind, title);
});
test('body decides ambiguous contest notices', () => {
  assert.equal(classifyNotice('경북대 체육대회 안내', '참가 신청 기간: 3. 2. ~ 3. 9.').kind, '공모전·대회');
  assert.equal(classifyNotice('국제 대회 개최 안내', '기조 강연과 발표 세션 일정').kind, '학술행사');
});
test('display titles drop year residue but keep distinguishing parts', () => {
  const t = {
    '2026. 1학기 농어촌희망재단 청년창업농장학생 선발 안내': '1학기 농어촌희망재단 청년창업농장학생 선발 안내',
    '[반도체특성화대학사업단] 2026 반도체 특성화 트랙 인재장학금 신청 안내(2026)': '[반도체특성화대학사업단] 반도체 특성화 트랙 인재장학금 신청 안내',
    '[등록금,생활비](재)최혁영장학회 장학생 추천 (∼2026)': '[등록금,생활비](재)최혁영장학회 장학생 추천',
    '[재업](본교 대학원진학예정자)2026.2학기 학부생 학업지원 장학금(G-Link장학금) 신청': '[재업](본교 대학원진학예정자) 2학기 학부생 학업지원 장학금(G-Link장학금) 신청',
    '[신효근 교수] 학부연구생(대학원 진학 예정자) 모집 (마감)': '[신효근 교수] 학부연구생(대학원 진학 예정자) 모집',
    '[영남문화연구원] 제12회 《영호남의 대화》 공동학술대회': '[영남문화연구원] 제12회 《영호남의 대화》 공동학술대회',
    '[반도체특성화대학사업단] 제6회 PBL 기반 반도체 프로젝트 경진대회 상금 신청 안내(7/10(금)~7/15(수) 18:00까지)': '[반도체특성화대학사업단] 제6회 PBL 기반 반도체 프로젝트 경진대회 상금 신청 안내',
    '「2026년 오픈소스 개발자대회」 개최 안내': '「오픈소스 개발자대회」 개최 안내',
    '제2회 골든시스 네트워크 챌린지 [신청: ~ 5.29.(금)]': '제2회 골든시스 네트워크 챌린지',
  };
  for (const [raw, display] of Object.entries(t)) assert.equal(displayTitle(raw), display);
  assert.equal(titleStatus('[신효근 교수] 학부연구생 모집 (마감)'), '마감');
  assert.equal(oneOff('[신효근 교수] 학부연구생(대학원 진학 예정자) 모집 (마감)'), true);
  assert.equal(oneOff('(재)경북대학교장학회 장학사업 안내'), false);
});
test('wevity list, closed list and detail pages are parsed', () => {
  const list = C.parseWevityList(fixture('wevity-list.html'));
  assert.equal(list.length, 4);
  assert.deepEqual(list[0], {
    ix: '112682', title: '한국벤처투자 스타트업에 날개를 대국민 AI 영상 공모전', organizer: '한국벤처투자',
    fields: '광고/마케팅, 영상/UCC/사진, 웹/모바일/IT, 예체능/미술/음악, 대외활동/서포터즈', statusText: '접수중', dday: 13,
  });
  // Mentoring programs in the contest section are not contests.
  assert.equal(C.wevityContest(list[1], '2026-12-17'), null);
  const end = C.parseWevityList(fixture('wevity-end.html'));
  assert.equal(C.wevityContest(end[0], '2026-12-17').applyEnd, '2026-08-25');
  const d = C.parseWevityDetail(fixture('wevity-detail.html'));
  assert.deepEqual(d, {
    title: '농업가치 확산을 위한 농심천심 대학(원)생 논문 공모전', organizer: '농업협동조합중앙회', eligibility: '대학생, 기타',
    fields: '기획/아이디어, 논문/리포트, 과학/공학, 예체능/미술/음악', applyStart: '2027-02-22', applyEnd: '2027-02-26',
    homepage: 'https://www.nonghyup.com/introduce/research/researchPaperCompetition.do',
  });
  const c = C.wevityContest(list[2], '2026-12-17', d);
  assert.equal(c.applyUrl, d.homepage);
  assert.equal(C.applyStatus(c, '2026-12-17'), '접수 예정');
  assert.equal(C.applyStatus(c, '2027-02-23'), '접수 중');
  assert.equal(C.applyStatus(c, '2027-02-27'), '마감');
  assert.equal(C.applyStatus({ applyStart: null, applyEnd: null }, '2027-02-27'), '일정 미확인');
});
test('application periods are read from board bodies', () => {
  assert.deepEqual(C.bodyDates('■ 접수기간: 2026. 3. 2.(월) ~ 3. 20.(금) 18:00', '2026-02-25'), { start: '2026-03-02', end: '2026-03-20' });
  assert.deepEqual(C.bodyDates('신청 기한 : 1월 9일(금)까지', '2026-12-18'), { start: null, end: '2027-01-09' });
  assert.equal(C.restrictionOf('전자공학부 재학생만 참가 가능'), '전자공학부 대상');
});

const mk = (o) => ({
  id: o.id, source: o.source || 'wevity', sourceName: o.sourceName || '위비티', externalId: o.id,
  rawTitle: o.title, title: displayTitle(o.title), seriesKey: C.seriesKey(o.title, o.organizer ?? '국토교통부'),
  edition: C.editionOf(o.title), organizer: o.organizer ?? '국토교통부', eligibility: o.eligibility ?? '대학생',
  restriction: o.restriction ?? null, fields: null, postedAt: o.postedAt ?? null, applyStart: o.applyStart ?? null,
  applyEnd: o.applyEnd ?? null, url: 'https://example.test/' + o.id, applyUrl: null, official: !!o.official,
  kind: '공모전·대회', reason: '', test: false,
});
test('two years of records give the observed period, not one invented date', () => {
  const w = dateWindow(['2025-03-14', '2026-03-17'], 2027, '접수 시작');
  assert.equal(w.center, null);
  assert.equal(w.from, '2027-03-14');
  assert.equal(w.to, '2027-03-17');
  assert.equal(w.text, '과거에는 3월 중순에 접수 시작 · 기록 2회');
  const r = analyzeContests([
    mk({ id: 'a', title: '2025년 국토교통 데이터 활용 경진대회', applyStart: '2025-01-20', applyEnd: '2025-02-20' }),
    mk({ id: 'b', title: '2026년 국토교통 데이터 활용 경진대회', applyStart: '2026-01-22', applyEnd: '2026-02-24' }),
  ], '2026-12-17');
  assert.equal(r.cards.length, 1);
  const card = r.cards[0];
  assert.equal(card.mode, 'forecast');
  assert.equal(card.start.text, '과거에는 1월 중순~1월 하순에 접수 시작 · 기록 2회');
  assert.equal(card.end.from, '2027-02-20');
  assert.equal(card.notes.length, 0);
});
test('more records use recency weighting and report variability', () => {
  const w = dateWindow(['2023-03-01', '2024-03-05', '2025-03-20'], 2026, '접수 시작');
  assert.equal(w.records, 3);
  assert.equal(w.rangeDays, 19);
  assert.ok(w.center > '2026-03-10' && w.center < '2026-03-16', w.center);
  assert.notEqual(w.to, w.from);
});
test('missing latest year and irregular timing are surfaced or excluded', () => {
  const missing = analyzeContests([
    mk({ id: 'a', title: '2023 스마트시티 아이디어 공모전', applyStart: '2023-02-01', applyEnd: '2023-02-28' }),
    mk({ id: 'b', title: '2024 스마트시티 아이디어 공모전', applyStart: '2024-02-03', applyEnd: '2024-02-29' }),
  ], '2026-12-17');
  assert.match(missing.cards[0].notes[0], /2026년 기록이 없어요/);
  const irregular = analyzeContests([
    mk({ id: 'a', title: '2025 해양 아이디어 공모전', applyStart: '2025-01-05' }),
    mk({ id: 'b', title: '2026 해양 아이디어 공모전', applyStart: '2026-06-01' }),
  ], '2026-12-17');
  assert.equal(irregular.cards.length, 0);
  assert.equal(irregular.stats.excludedIrregular, 1);
});
test('an official announcement replaces the forecast for the same contest', () => {
  const r = analyzeContests([
    mk({ id: 'a', title: '2025년 국토교통 데이터 활용 경진대회', applyStart: '2025-01-20', applyEnd: '2025-02-20' }),
    mk({ id: 'b', title: '2026년 국토교통 데이터 활용 경진대회', applyStart: '2026-01-22', applyEnd: '2026-02-24' }),
    mk({ id: 'c', title: '[공고] 2027년 국토교통 데이터 활용 경진대회 참가팀 모집', applyStart: '2027-01-26', applyEnd: '2027-02-27', source: 'manual', sourceName: '관리자 등록', official: true }),
  ], '2026-12-17');
  assert.equal(r.cards.length, 1);
  assert.equal(r.cards[0].mode, 'official');
  assert.equal(r.cards[0].status, '접수 예정');
  assert.equal(r.cards[0].applyEnd, '2027-02-27');
  assert.ok(r.cards[0].replacedForecast.start);
});
test('same contest on several sites is one card; official schedule wins', () => {
  const listing = mk({ id: 'w', title: 'DEEPX NPU Physical AI Challenge 2027 참가팀 모집', organizer: '딥엑스', applyEnd: '2027-01-10' });
  const official = mk({ id: 'm', title: '[대회 안내] DEEPX NPU Physical AI Challenge 2027 참가팀 모집', organizer: '(주)딥엑스', applyEnd: '2027-01-17', official: true, source: 'manual', sourceName: '관리자 등록' });
  const merged = mergeCycle([listing, official]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].applyEnd, '2027-01-17');
  const r = analyzeContests([listing, official], '2026-12-17');
  assert.equal(r.cards.length, 1);
  assert.equal(r.cards[0].sources.length, 2);
  // Different target groups stay separate.
  const other = mk({ id: 'x', title: 'DEEPX NPU Physical AI Challenge 2027 참가팀 모집', organizer: '딥엑스', applyEnd: '2027-01-10', restriction: '대학원생 대상' });
  assert.equal(mergeCycle([listing, other]).length, 2);
});
test('backtest predicts the latest year from earlier years', () => {
  const r = analyzeContests([
    mk({ id: 'a', title: '2023 공공데이터 경진대회', postedAt: '2023-04-01', applyStart: '2023-04-10', applyEnd: '2023-05-10' }),
    mk({ id: 'b', title: '2024 공공데이터 경진대회', postedAt: '2024-04-03', applyStart: '2024-04-12', applyEnd: '2024-05-12' }),
    mk({ id: 'c', title: '2025 공공데이터 경진대회', postedAt: '2025-04-05', applyStart: '2025-04-14', applyEnd: '2025-05-20' }),
  ], '2026-12-17');
  assert.deepEqual(r.backtest.map((x) => x.field), ['게시일', '접수 시작일', '접수 마감일']);
  assert.equal(r.backtest[1].errorDays, 2);
});
test('calendar export parses, keeps all-day dates and separates forecast from official', () => {
  const r = analyzeContests([
    mk({ id: 'a', title: '2025년 국토교통 데이터 활용 경진대회', applyStart: '2025-01-20', applyEnd: '2025-02-20' }),
    mk({ id: 'b', title: '2026년 국토교통 데이터 활용 경진대회', applyStart: '2026-01-22', applyEnd: '2026-02-24' }),
    mk({ id: 'o', title: '농심천심 대학생 논문 공모전, 제1회', organizer: '농협', applyStart: '2027-02-22', applyEnd: '2027-02-26' }),
  ], '2026-12-17');
  const ics = buildCalendar(calendarEvents(r.cards), new Date('2026-12-17T00:00:00Z'));
  const comp = new ICAL.Component(ICAL.parse(ics));
  const events = comp.getAllSubcomponents('vevent').map((e) => new ICAL.Event(e));
  assert.equal(events.length, 4);
  const official = events.find((e) => e.summary.startsWith('[공식]') && e.summary.endsWith('접수 마감'));
  assert.equal(official.startDate.isDate, true);
  assert.equal(official.startDate.toString(), '2027-02-26');
  assert.equal(official.endDate.toString(), '2027-02-27');
  const predicted = events.find((e) => e.summary.startsWith('[예상]') && e.summary.includes('접수 시작'));
  assert.equal(predicted.startDate.toString(), '2027-01-20');
  assert.equal(predicted.endDate.toString(), '2027-01-23');
  assert.match(predicted.description, /예상 일정이며 확정이 아닙니다/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  assert.match(buildCalendar([{ uid: 't', title: '시간 있는 마감', date: '2027-01-09', time: '18:00', kind: '공식', description: '', url: null }]), /DTSTART;TZID=Asia\/Seoul:20270109T180000/);
});
test('alerts: start, deadline, no duplicates, reschedule on change, opt-out', async () => {
  const db = memoryD1();
  const now = '2027-02-20T00:00:00.000Z';
  await db.prepare("INSERT INTO alert_settings (user_id,email,enabled,token,updated_at) VALUES ('u','u@example.test',1,'abcdabcdabcdabcdabcdabcdabcdabcd',?)").bind(now).run();
  const c = mk({ id: 'o', title: '농심천심 대학생 논문 공모전', organizer: '농협', applyStart: '2027-02-22', applyEnd: '2027-02-26', official: true });
  const key = analyzeContests([c], '2027-02-20').cards[0].seriesKey;
  await db.prepare("INSERT INTO saved_contests (user_id,series_key,title,created_at) VALUES ('u',?,?,?)").bind(key, 't', '2027-01-01T00:00:00Z').run();
  const sent = [];
  const fetcher = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); };
  const env = { RESEND_API_KEY: 'test', ALERT_FROM_EMAIL: 'alerts@example.test' };
  const run = async (today, contest = c) => runAlerts(db, env, analyzeContests([contest], today).cards, new Map([['official:o', '2027-02-10T00:00:00Z']]), today, 'https://site.test', fetcher, now);
  let r = await run('2027-02-20');
  assert.equal(r.sent, 1); // official notice registered after saving
  r = await run('2027-02-22');
  assert.equal(r.sent, 1);
  assert.match(sent.at(-1).subject, /접수 시작/);
  r = await run('2027-02-23');
  assert.equal(r.sent, 1);
  assert.match(sent.at(-1).subject, /마감 임박/);
  r = await run('2027-02-24');
  assert.equal(r.sent, 0); // no duplicates
  // Organizer extends the deadline: a new deadline alert is scheduled.
  r = await run('2027-03-02', { ...c, applyEnd: '2027-03-05' });
  assert.equal(r.sent, 1);
  assert.match(sent.at(-1).text, /마감 2027-03-05/);
  await db.prepare('UPDATE alert_settings SET enabled=0').run();
  r = await run('2027-03-04', { ...c, applyEnd: '2027-03-05' });
  assert.equal(r.users, 0);
  // Without mail settings nothing is sent and nothing is logged as sent.
  await db.prepare('UPDATE alert_settings SET enabled=1').run();
  r = await runAlerts(db, {}, analyzeContests([{ ...c, applyEnd: '2027-03-09' }], '2027-03-07').cards, new Map(), '2027-03-07', 'https://site.test', fetcher, now);
  assert.equal(r.configured, false);
  assert.equal(r.sent, 0);
  assert.equal(r.due, 1);
});
test('collector stores listings, details and keeps history without test rows', async () => {
  const db = memoryD1();
  const pages = {
    list: fixture('wevity-list.html'),
    end: fixture('wevity-end.html'),
    detail: fixture('wevity-detail.html'),
  };
  const fetcher = async (url) => (url.includes('gbn=view') ? pages.detail : url.includes('mode=end') ? pages.end : pages.list);
  const s = await collectWevity(db, fetcher, { today: '2026-12-17', now: '2026-12-17T00:00:00Z', pause: 0, maxRequests: 40 });
  assert.equal(s.ok, true);
  const rows = await loadContests(db);
  assert.ok(rows.some((r) => r.id === 'wevity:109726' && r.applyEnd));
  assert.ok(!rows.some((r) => r.id === 'wevity:112688'), 'mentoring program skipped');
  await upsertContest(db, { ...rows[0], id: 'manual:test', test: true }, '2026-12-17T00:00:00Z');
  assert.equal((await loadContests(db)).some((r) => r.id === 'manual:test'), false);
});
test('calendar text escapes commas, semicolons and newlines', () => {
  const ics = buildCalendar([{ uid: 'e', title: 'A, B; C', date: '2027-01-09', kind: '공식', description: '줄1\n줄2', url: null }]);
  assert.ok(ics.includes('SUMMARY:[공식] A\\, B\\; C'));
  assert.ok(ics.includes('DESCRIPTION:줄1\\n줄2'));
});
