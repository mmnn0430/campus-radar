import test from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({
  resolve(specifier, context, next) {
    return next(
      /^\.\/(?:campus|schools|classify|forecast|contests)$/.test(specifier)
        ? specifier + '.ts'
        : specifier,
      context,
    );
  },
});
const {
  addMonths,
  analyze,
  articleBody,
  classify,
  detailLink,
  entities,
  forecastTitle,
  parseNotices,
  sameEvent,
  todayKST,
  validDate,
} = await import('../lib/campus.ts');
const base =
  'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=1&menu_idx=67';
const { supportedBoard } = await import('../lib/boards.ts');
test('stored SW education board remains supported, but its detail page is not a source', () => {
  assert.equal(
    supportedBoard('https://swedu.knu.ac.kr/05_sub/01_sub.html'),
    true,
  );
  assert.equal(
    supportedBoard(
      'https://swedu.knu.ac.kr/05_sub/01_sub.html?no=671&bbs_cmd=view',
    ),
    false,
  );
  assert.equal(
    supportedBoard('https://www.knu.ac.kr.evil.example/05_sub/01_sub.html'),
    false,
  );
});
test('SW education preserves article parameters and extracts only its article body', () => {
  const link = detailLink(
    '<a href="?no=671&bbs_cmd=view&page=1&bbs_code=Site_BBS_1#contents">',
    'https://swedu.knu.ac.kr/05_sub/01_sub.html',
  );
  assert.equal(new URL(link).searchParams.get('no'), '671');
  assert.equal(new URL(link).searchParams.get('bbs_code'), 'Site_BBS_1');
  assert.equal(
    articleBody(
      '<div class="board-wrap detail"><div class="cons"><p>SW교육 공지 내용</p></div><div class="files">파일 메뉴</div></div>',
    ),
    'SW교육 공지 내용',
  );
});
const notice = (date, title = '미래인재 장학생 선발 안내', content = '') => ({
  date,
  title,
  content,
  source: '경북대 공지',
  kind: '장학금',
  url: 'https://www.knu.ac.kr/article?id=' + date,
});
test('malformed university href does not leak into the title', () => {
  const html = `<tr><td class="subject"><a href="/view?btin.page=/>&btin.search_text=" onclick="doRead('1338165', '000000', '1', 'row');return false;">2026학년도 미래인재 장학생 선발 안내</a></td><td class="date">2026/08/21</td></tr>`;
  const { notices } = parseNotices(html, '경북대 공지', base);
  assert.equal(notices[0].title, '2026학년도 미래인재 장학생 선발 안내');
  const u = new URL(notices[0].url);
  assert.equal(u.searchParams.get('btin.doc_no'), '1338165');
  assert.equal(u.searchParams.get('btin.bbs_cde'), '1');
});
test('date in title never becomes the posting date; span titles survive', () => {
  const html =
    '<tr><td class="subject"><a href="?id=1"><span>2026/10/21 미래인재 장학 프로그램 모집</span></a></td><td class="date">2026/09/05</td></tr>';
  assert.equal(parseNotices(html, 'KNU', base).notices[0].date, '2026-09-05');
});
test('academic and SEE detail URLs preserve identifiers', () => {
  const academic = detailLink(
    `<a href="javascript:doRead('stu_812', 'top', '11788485307325');">`,
    base.replace(
      'list.action?bbs_cde=1&menu_idx=67',
      'stdList.action?menu_idx=42',
    ),
  );
  assert.equal(new URL(academic).searchParams.get('bltn_no'), '11788485307325');
  const see = detailLink(
    '<a href="?pg=vv&fidx=105553&gtid=notice&amp;page=1">',
    'https://see.knu.ac.kr/content/board/notice.html',
  );
  assert.equal(new URL(see).searchParams.get('gtid'), 'notice');
  assert.equal(new URL(see).searchParams.get('page'), '1');
});
test('unknown JavaScript and foreign URLs are not fabricated as article links', () => {
  assert.equal(detailLink('<a href="javascript:other(1)">', base), null);
  assert.equal(detailLink('<a href="https://evil.example/">', base), null);
  assert.equal(detailLink('<a href="#">', base), null);
});
test('entities decode only complete entities', () => {
  assert.equal(entities('&gtid=notice &amp; &#xAC00;'), '&gtid=notice & 가');
});
test('body extraction excludes shared navigation and footer', () => {
  const html =
    '<nav>학교 공통 메뉴</nav><div class="board_cont"><p>진짜 내용 <b>장학금</b></p><div>신청기간</div></div><footer>공통 개인정보</footer>';
  assert.equal(articleBody(html), '진짜 내용 장학금 신청기간');
  assert.equal(articleBody('<nav>공통 메뉴</nav>'), '');
  assert.equal(
    articleBody('<td class="contentview"><p>학부 본문</p></td>'),
    '학부 본문',
  );
});
test('different semesters and unrelated titles are not merged by common text', () => {
  assert.equal(
    sameEvent(
      notice('2024-09-01', '1학기 미래인재 장학금'),
      notice('2025-09-01', '2학기 미래인재 장학금'),
    ),
    false,
  );
  const shared = '공통 메뉴 개인정보 학교 안내 장학생 지원 신청 '.repeat(30);
  assert.equal(
    sameEvent(
      notice('2024-09-01', '푸른등대 생활비 장학생', shared),
      notice('2025-09-01', '국가장학금 학자금 신청', shared),
    ),
    false,
  );
});
test('recent three calendar years and two prior years are required', () => {
  assert.equal(
    analyze([notice('2023-10-01'), notice('2024-10-01')], '2026-09-05')
      .predictions.length,
    0,
  );
  assert.equal(
    analyze([notice('2024-10-01'), notice('2025-10-03')], '2026-09-05')
      .predictions[0].predicted,
    '2026-10-01',
  );
  // Two records give the observed period, not one date with a default ±3 days.
  const p = analyze(
    [notice('2024-10-01'), notice('2025-10-03')],
    '2026-09-05',
  ).predictions[0];
  assert.equal(p.window.center, null);
  assert.equal(p.window.to, '2026-10-03');
  assert.equal(p.window.text, '과거에는 10월 초에 게시 · 기록 2회');
  assert.equal(p.stability, '기록 2회');
  assert.equal(p.spread, 1);
});
test('already posted event is suppressed, another semester is not', () => {
  const result = analyze(
    [notice('2024-10-01'), notice('2025-10-03'), notice('2026-09-02')],
    '2026-09-05',
  );
  assert.equal(result.predictions.length, 0);
  assert.equal(result.dedup.suppressedPosted, 1);
  assert.equal(result.comparisons.length, 1);
});
test('duplicate reminders within one year are not multiple years of evidence', () => {
  assert.equal(
    analyze([notice('2025-10-01'), notice('2025-10-03')], '2026-09-05')
      .predictions.length,
    0,
  );
});
test('missing previous-year source is never invented', () => {
  const result = analyze(
    [notice('2024-01-02'), notice('2025-01-04')],
    '2026-12-20',
  );
  assert.equal(result.predictions[0].predicted, '2027-01-02');
  assert.match(result.predictions[0].notes[0], /2026년 기록이 없어요/);
  assert.deepEqual(
    result.predictions[0].history.map((n) => n.date),
    ['2025-01-04', '2024-01-02'],
  );
});
test('month ends, Korea midnight and invalid dates', () => {
  assert.equal(addMonths('2026-08-31', 3), '2026-11-30');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(todayKST(new Date('2026-09-04T15:01:00Z')), '2026-09-05');
  assert.equal(validDate('2026-02-30'), false);
});
test('forecast dates are in chronological order and within horizon', () => {
  const result = analyze(
    [
      notice('2024-12-10'),
      notice('2025-12-11'),
      notice('2024-10-03', '푸른등대 장학생'),
      notice('2025-10-01', '푸른등대 장학생'),
    ],
    '2026-09-05',
  );
  assert.equal(result.predictions.length, 1);
  assert.equal(result.predictions[0].predicted, '2026-10-01');
});
test('same article is shown only once', () => {
  const n = notice('2026-09-01');
  assert.equal(analyze([n, { ...n }], '2026-09-05').latest.length, 1);
});

test('actual notices returns the latest 100 unique articles, newest first', () => {
  const input = Array.from({ length: 105 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 4, i + 1)).toISOString().slice(0, 10);
    return notice(date, '미래인재 장학생 선발 안내', '본문은 목록에서 제외');
  });
  const result = analyze([...input, ...input.slice(-20)], '2026-09-05');
  assert.equal(result.collected, 105);
  assert.equal(result.latest.length, 100);
  assert.deepEqual(
    result.latest.map((n) => n.url),
    input
      .slice(5)
      .reverse()
      .map((n) => n.url),
  );
  assert.ok(result.latest.every((n) => n.content === ''));
  assert.equal(analyze(input.slice(0, 42), '2026-09-05').latest.length, 42);
  assert.equal(analyze([], '2026-09-05').latest.length, 0);
});
test('field trips are not scholarships; old deadlines are not future deadlines', () => {
  assert.equal(classify('반도체 연구소 현장학습 참가 모집'), '교내 프로그램');
  assert.equal(
    forecastTitle('2025 크레텍 장학생 추천: 10.28.(화) 15:00까지'),
    '크레텍 장학생 추천',
  );
});
test('rolling recruitment and selection results do not create annual forecasts', () => {
  for (const title of ['대학원생 모집(상시)', '미래인재 장학생 선발 결과 안내'])
    assert.equal(
      analyze(
        [notice('2024-10-01', title), notice('2025-10-01', title)],
        '2026-09-05',
      ).predictions.length,
      0,
    );
});
