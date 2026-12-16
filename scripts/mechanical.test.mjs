import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    return next(
      /^\.\/(campus|schools|classify|forecast|contests)$/.test(specifier) ? specifier + '.ts' : specifier,
      context,
    );
  },
});
const {
  detailLink,
  parseNotices,
  articleBody,
  mechanicalArticleTitle,
  normalizeUrl,
  safeUrl,
} = await import('../lib/campus.ts');
const { supportedBoard, defaultsForSchool, fetchHtml } =
  await import('../lib/boards.ts');
const base = 'http://me.pusan.ac.kr/new/sub05/sub01_05.php';
test('mechanical board uses a tightly scoped public HTTP exception', () => {
  assert.equal(supportedBoard(base, 'pnu'), true);
  assert.equal(supportedBoard(base, 'knu'), false);
  for (const url of [
    'http://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN095',
    'http://me.pusan.ac.kr/login.php',
    'http://me.pusan.ac.kr/new/commonboard/del.php',
    'http://me.pusan.ac.kr.evil.example/new/sub05/sub01_05.php',
    'http://user:pass@me.pusan.ac.kr/new/sub05/sub01_05.php',
    base + '?page_mode=write',
    base + '?db=hakbunotice',
    base + '?page_mode=delete&seq=2',
    base + '?page=1&page=2',
    base + '?CSRFToken=unexpected',
    base + '?page=0',
  ])
    assert.equal(safeUrl(url), false, url);
  assert.equal(defaultsForSchool('pnu').length, 5);
  assert.ok(
    defaultsForSchool('pnu').every((source) =>
      supportedBoard(source.url, 'pnu'),
    ),
  );
});
test('goDetail resolves to the right board and original post, not the listing', () => {
  const url = detailLink('<a href="javascript:goDetail(361)">', base);
  assert.equal(new URL(url).searchParams.get('db'), 'supervision');
  assert.equal(new URL(url).searchParams.get('seq'), '361');
  assert.equal(new URL(url).searchParams.get('page_mode'), 'view');
  assert.equal(supportedBoard(url, 'pnu'), false);
  assert.equal(
    detailLink('<a href="javascript:goDetail(361);goDelete()">', base),
    null,
  );
  assert.equal(
    detailLink(
      '<a href="javascript:goDetail(361)">',
      'https://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN095',
    ),
    null,
  );
});
test('aliases and tab URLs identify the same post, but different boards stay distinct', () => {
  assert.equal(
    normalizeUrl(
      'https://www.me.pusan.ac.kr/new/sub05/sub01_05.php?db=supervision&page=3',
    ),
    base,
  );
  const a = normalizeUrl(base + '?db=supervision&seq=361&page_mode=view');
  const b = normalizeUrl(
    'https://www.me.pusan.ac.kr/new/sub05/sub01_01.php?db=supervision&seq=361&page_mode=view&page=2',
  );
  assert.equal(a, b);
  assert.notEqual(
    a,
    normalizeUrl(
      'http://me.pusan.ac.kr/new/sub05/sub01_01.php?db=hakbunotice&seq=361&page_mode=view',
    ),
  );
});
test('mobile dates, author, view count and category labels never leak into the title', () => {
  const row = `<tr><td class="title left"><a href="javascript:goDetail(361)"><span class="type"><span class="head">학부</span></span>2026학년도 2학기 장학생 모집<span class="mobile-info"><span>2026-09-01</span><span>홍*동</span><span>447</span></span></a></td><td class="date">2026-09-01</td></tr>`;
  const result = parseNotices(row, '기계공학부 장학', base);
  assert.equal(result.notices[0].title, '2026학년도 2학기 장학생 모집');
  assert.equal(result.notices[0].date, '2026-09-01');
  assert.equal(result.notices[0].kind, '장학금');
  assert.equal(new URL(result.notices[0].url).searchParams.get('seq'), '361');
});
test('detail extraction restores the full title and only takes the article body', () => {
  const html =
    '<div class="board-view"><dl><dt>제목</dt><dd>2026학년도 2학기 장학생 선발 모집 안내</dd></dl><dl><dt>작성자</dt><dd>홍*동</dd></dl></div><div class="board-contents clear"><p>지원 자격과 신청 방법</p></div><footer>공통 메뉴</footer>';
  assert.equal(
    mechanicalArticleTitle(html, base),
    '2026학년도 2학기 장학생 선발 모집 안내',
  );
  assert.equal(articleBody(html), '지원 자격과 신청 방법');
  assert.equal(mechanicalArticleTitle(html, 'https://www.knu.ac.kr/'), null);
});
test('HTTP redirect to an unrecognized host or action is never fetched', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(null, {
      status: 302,
      headers: { Location: '/new/commonboard/del.php' },
    });
  };
  try {
    await assert.rejects(fetchHtml(base), /허용되지 않은 이동 주소/);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
