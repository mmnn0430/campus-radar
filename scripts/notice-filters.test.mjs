import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeCategoryView } from '../lib/notice-filters.ts';
const notices = Object.freeze([
  Object.freeze({
    title: '장학생 모집',
    source: '경북대 공지',
    kind: '장학금',
    date: '2026-09-05',
    url: 'https://example.test/scholarship',
  }),
  Object.freeze({
    title: '공모전 접수',
    source: '경북대 공지',
    kind: '공모전',
    date: '2026-09-04',
    url: 'https://example.test/contest',
  }),
  Object.freeze({
    title: '교내 캠프 모집',
    source: '전자공학부',
    kind: '교내 프로그램',
    date: '2026-09-03',
    url: 'https://example.test/camp',
  }),
  Object.freeze({
    title: '생활비 장학생',
    source: '전자공학부',
    kind: '장학금',
    date: '2026-09-02',
    url: 'https://example.test/grant',
  }),
]);
test('all categories retains every notice and chronological order', () => {
  assert.deepEqual(noticeCategoryView(notices, '전체').notices, notices);
});
test('each category shows only its notices and keeps original URLs', () => {
  for (const category of ['공모전', '장학금', '교내 프로그램']) {
    const result = noticeCategoryView(notices, category);
    assert.deepEqual(
      result.notices,
      notices.filter((n) => n.kind === category),
    );
    assert.ok(result.notices.every((n) => notices.includes(n)));
  }
});
test('category counts describe the whole loaded list, not just the selection', () => {
  assert.deepEqual(noticeCategoryView(notices, '장학금').counts, {
    전체: 4,
    장학금: 2,
    공모전: 1,
    '교내 프로그램': 1,
  });
});
test('empty category and unloaded list return an honest empty result', () => {
  assert.equal(
    noticeCategoryView(notices.slice(0, 1), '공모전').notices.length,
    0,
  );
  assert.deepEqual(noticeCategoryView([], '장학금'), {
    counts: { 전체: 0 },
    notices: [],
  });
});
test('switching back to all or refreshing does not retain a stale category result', () => {
  noticeCategoryView(notices, '장학금');
  assert.equal(noticeCategoryView(notices, '전체').notices.length, 4);
  assert.equal(
    noticeCategoryView(notices.slice(1), '장학금').counts['장학금'],
    1,
  );
});
test('search matches titles while preserving newest-first order and original links', () => {
  const result = noticeCategoryView(notices, '전체', '모집');
  assert.deepEqual(result.notices, [notices[0], notices[2]]);
  assert.ok(result.notices.every((notice) => notices.includes(notice)));
});
test('search matches board names and combines with category selection', () => {
  assert.deepEqual(noticeCategoryView(notices, '전체', '전자공학부').notices, [
    notices[2],
    notices[3],
  ]);
  assert.deepEqual(
    noticeCategoryView(notices, '장학금', '전자공학부').notices,
    [notices[3]],
  );
  assert.equal(
    noticeCategoryView(notices, '공모전', '전자공학부').notices.length,
    0,
  );
});
test('search category badges count all matching categories regardless of selection', () => {
  const expected = { 전체: 2, 장학금: 1, '교내 프로그램': 1 };
  assert.deepEqual(
    noticeCategoryView(notices, '장학금', '모집').counts,
    expected,
  );
  assert.deepEqual(
    noticeCategoryView(notices, '공모전', '모집').counts,
    expected,
  );
});
test('all search words must match, including words across the title and board', () => {
  assert.deepEqual(
    noticeCategoryView(notices, '전체', '  전자공학부   모집  ').notices,
    [notices[2]],
  );
  assert.equal(
    noticeCategoryView(notices, '전체', '전자공학부 모집 장학생').notices
      .length,
    0,
  );
});
test('search ignores Latin letter case and normalizes decomposed Korean', () => {
  const fixture = [{ title: 'KNU 장학생', source: '공지', kind: '장학금' }];
  assert.deepEqual(
    noticeCategoryView(fixture, '전체', 'knu 장학생'.normalize('NFD')).notices,
    fixture,
  );
});
test('empty or cleared searches restore the list without retaining stale matches', () => {
  noticeCategoryView(notices, '전체', '검색결과없음');
  for (const query of ['', '   ', '\t\n']) {
    assert.deepEqual(
      noticeCategoryView(notices, '전체', query).notices,
      notices,
    );
    assert.equal(noticeCategoryView(notices, '전체', query).counts['전체'], 4);
    assert.deepEqual(noticeCategoryView(notices, '장학금', query).notices, [
      notices[0],
      notices[3],
    ]);
  }
});
test('no results and unloaded data return zero counts', () => {
  for (const fixture of [notices, []]) {
    assert.deepEqual(noticeCategoryView(fixture, '전체', '일치없음'), {
      counts: { 전체: 0 },
      notices: [],
    });
  }
});
test('punctuation is literal, not regular expression syntax', () => {
  const fixture = [
    { title: '[장학] C++ (A.B)', source: '공지', kind: '장학금' },
  ];
  for (const query of ['[장학]', 'C++', '(A.B)']) {
    assert.deepEqual(
      noticeCategoryView(fixture, '전체', query).notices,
      fixture,
    );
  }
  for (const query of ['.*', 'A+B', '<script>']) {
    assert.equal(noticeCategoryView(fixture, '전체', query).notices.length, 0);
  }
});
test('only titles and board names are searchable, not omitted bodies or URLs', () => {
  const fixture = [
    {
      title: '장학생',
      kind: '장학금',
      content: '본문전용',
      url: 'https://example.test/url-only',
    },
  ];
  for (const query of ['본문전용', 'url-only', '장학금']) {
    assert.equal(noticeCategoryView(fixture, '전체', query).notices.length, 0);
  }
  assert.deepEqual(
    noticeCategoryView(fixture, '전체', '장학생').notices,
    fixture,
  );
});
test('a newly loaded school searches only its own records', () => {
  noticeCategoryView(notices, '전체', '장학생');
  const pnu = [{ title: '장학생 모집', source: '부산대 공지', kind: '장학금' }];
  assert.deepEqual(noticeCategoryView(pnu, '전체', '장학생').notices, pnu);
  assert.equal(noticeCategoryView(pnu, '전체', '경북대').notices.length, 0);
});
