import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastSeries } from '../lib/forecast.ts';
import type { Posting } from '../lib/db.ts';
import { classify, isFollowUp, seriesKey } from '../lib/text.ts';

let id = 0;
const p = (title: string, postedAt: string | null, extra: Partial<Posting> = {}): Posting => ({
  id: ++id, sourceId: 1, sourceName: '테스트', schoolId: 'knu', title, url: 'https://x/' + id,
  category: classify(title), seriesKey: seriesKey(title), postedAt, applyStart: null, applyEnd: null,
  organizer: null, followUp: isFollowUp(title), manual: false, upcoming: false, homeUrl: null, prize: null, ...extra,
});

test('series key ignores years, editions and dates', () => {
  assert.equal(seriesKey('2025학년도 2학기 교내 장학생 선발 안내'), seriesKey('[마감] 2026학년도 2학기 교내 장학생 선발 공고'));
  assert.equal(seriesKey('제5회 SW 경진대회 참가팀 모집 (~3.15)'), seriesKey('제6회 SW 경진대회 참가팀 모집(3/2~3/20)'));
  assert.notEqual(seriesKey('2026학년도 1학기 장학생 선발'), seriesKey('2026학년도 2학기 장학생 선발'));
});

test('spacing alone never splits a contest (case seen on the live site)', () => {
  const before = '2025 COSS 차세대 반도체 Microcontroller(MCU) 응용 경진대회';
  const now = '2026 COSS 차세대반도체 Microcontroller(MCU) 응용경진대회';
  assert.equal(seriesKey(before), seriesKey(now));
  const { forecasts } = forecastSeries([p(before, null, { applyEnd: '2025-09-30' }), p(now, null, { applyEnd: '2026-09-18' })], '2026-12-31');
  assert.equal(forecasts.length, 1);
  assert.equal(forecasts[0].start, '2027-09-11');
});

test('classify', () => {
  assert.equal(classify('2026 하계 교환학생 파견 모집'), 'intl');
  assert.equal(classify('국가근로장학생 모집'), 'scholarship');
  assert.equal(classify('제3회 AI 해커톤'), 'contest');
  assert.equal(classify('KB 대학생 서포터즈 10기'), 'activity');
});

test('yearly series forecast with deadline', () => {
  const list = [
    p('2024 SW 경진대회 참가 모집', '2024-03-04', { applyEnd: '2024-03-25' }),
    p('2025 SW 경진대회 참가 모집', '2025-03-10', { applyEnd: '2025-03-31' }),
    p('2026 SW 경진대회 참가 모집', '2026-03-06', { applyEnd: '2026-03-27' }),
    p('2026 SW 경진대회 수상자 발표', '2026-05-01'),
  ];
  const { forecasts } = forecastSeries(list, '2026-12-17');
  assert.equal(forecasts.length, 1);
  const f = forecasts[0];
  assert.equal(f.start, '2027-03-01');
  assert.equal(f.end, '2027-03-13');
  assert.equal(f.expected, '2027-03-06');
  assert.equal(f.deadline, '2027-03-27');
  assert.equal(f.confidence, 'high');
  assert.equal(f.history.length, 3);
});

test('this year not posted yet: forecasts this year', () => {
  const list = [p('교환학생 파견 모집 2024', '2024-12-20'), p('교환학생 파견 모집 2025', '2025-12-28')];
  const f = forecastSeries(list, '2026-12-17').forecasts[0];
  assert.equal(f.start, '2026-12-13');
  assert.equal(f.confidence, 'medium');
});

test('year-boundary series stays together', () => {
  const list = [p('동계 해외연수 참가자 모집 2024', '2024-12-28'), p('동계 해외연수 참가자 모집 2025', '2026-01-03')];
  // 2025-12-28 equivalent was posted on 2026-01-03; both are one cycle apart.
  const f = forecastSeries(list, '2026-02-01').forecasts[0];
  assert.ok(f.start.startsWith('2026-12'));
});

test('twice a year is skipped, single year ignored', () => {
  const list = [
    p('PBL 경진대회 모집', '2025-05-01'), p('PBL 경진대회 모집 ', '2025-11-01'),
    p('PBL 경진대회 모집', '2026-05-03'),
    p('한 번뿐인 행사 안내', '2026-04-01'),
  ];
  const r = forecastSeries(list, '2026-12-17');
  assert.equal(r.forecasts.length, 0);
  assert.equal(r.skipped.length, 1);
});

test('next title advances years and editions', async () => {
  const { nextTitle } = await import('../lib/forecast.ts');
  assert.equal(nextTitle('제5회 SW 해커톤 참가팀 모집 (~3.18)', 1), '제6회 SW 해커톤 참가팀 모집');
  assert.equal(nextTitle('2026학년도 1학기 국가근로장학금 학생 신청 안내', 1), '2027학년도 1학기 국가근로장학금 학생 신청 안내');
});

test('editions advance without 제 as well, by as many as the records show', async () => {
  const { nextTitle } = await import('../lib/forecast.ts');
  assert.equal(nextTitle('2026 LH 주거복지 청년기자단 11기 모집', 1), '2027 LH 주거복지 청년기자단 12기 모집');
  assert.equal(nextTitle('2026년 20회 국방홍보 영상공모전', 1), '2027년 21회 국방홍보 영상공모전');
  assert.equal(nextTitle('한솔제지 제9회 인스퍼어워드(9th INSPER Awards)', 1), '한솔제지 제10회 인스퍼어워드(10th INSPER Awards)');
  assert.equal(nextTitle('수원 청년 기자단 1기 추가모집', 1, null), '수원 청년 기자단 추가모집');
  assert.equal(nextTitle('제3회 숲 영상 공모전', 1, null), '숲 영상 공모전');
  assert.equal(nextTitle('10기가 인터넷 서포터즈 모집', 1), '10기가 인터넷 서포터즈 모집');

  const next = (a: string, b: string) =>
    forecastSeries([p(a, null, { applyEnd: '2025-09-10' }), p(b, null, { applyEnd: '2026-09-08' })], '2026-12-31').forecasts[0].title;
  assert.equal(next('유니 서포터즈 7기 모집', '유니 서포터즈 9기 모집'), '유니 서포터즈 11기 모집', 'two groups a year');
  assert.equal(next('유니 서포터즈 모집', '유니 서포터즈 9기 모집'), '유니 서포터즈 10기 모집', 'one known edition');
  assert.equal(next('유니 기자단 1기 모집', '유니 기자단 1기 추가모집'), '유니 기자단 추가모집', 'did not advance: no number is made up');
});

test('a deadline that could fall before applications open is not stated', () => {
  const call = (title: string, applyStart: string, applyEnd: string) => p(title, null, { applyStart, applyEnd });
  const wide = forecastSeries([
    call('2024 통계 활용대회', '2024-05-08', '2024-06-21'), call('2025 통계 활용대회', '2025-03-27', '2025-04-30'), call('2026 통계 활용대회', '2026-04-06', '2026-05-07'),
  ], '2026-12-31').forecasts[0];
  assert.deepEqual([wide.start, wide.end, wide.deadline], ['2027-03-24', '2027-05-11', null]);
  const steady = forecastSeries([call('2025 바다 공모전', '2025-04-03', '2025-05-07'), call('2026 바다 공모전', '2026-04-01', '2026-05-06')], '2026-12-31').forecasts[0];
  assert.ok(steady.deadline! > steady.end);
});

test('learning when calls opened never costs a forecast', () => {
  const call = (title: string, applyStart: string | null, applyEnd: string | null, extra = {}) => p(title, null, { applyStart, applyEnd, ...extra });
  // Both known: the forecast is about the opening day.
  const both = forecastSeries([call('2025 숲 공모전', '2025-06-10', '2025-07-31'), call('2026 숲 공모전', '2026-06-08', '2026-07-30')], '2026-12-31').forecasts[0];
  assert.deepEqual([both.basis, both.opens, both.start], ['posted', true, '2027-06-01']);
  // Openings far apart (more than 90 days, or less than nine months between them), closing days steady: back to the closing day.
  for (const openings of [['2025-02-01', '2026-06-20'], ['2025-07-25', '2026-02-01']]) {
    const r = forecastSeries([call('2025 숲 공모전', openings[0], '2025-07-31'), call('2026 숲 공모전', openings[1], '2026-07-30')], '2026-12-31');
    assert.deepEqual([r.forecasts[0]?.basis, r.skipped.length], ['deadline', 0], openings.join());
  }
  // Open almost all year: the closing day of this call is not a sign of the next one.
  const long = forecastSeries([call('2025 봉사 수기 공모전', '2025-01-20', '2025-12-10'), call('2026 봉사 수기 공모전', '2026-01-19', '2026-12-11')], '2026-12-31').forecasts[0];
  assert.equal(long.start, '2027-01-12');
  // A board posting twice a year is still skipped, though only the spring posts state a closing day.
  const twice = forecastSeries([
    p('학습 튜터 모집', '2025-03-02', { applyEnd: '2025-03-20' }), p('학습 튜터 모집', '2025-09-01'), p('학습 튜터 모집', '2026-03-03', { applyEnd: '2026-03-21' }),
  ], '2026-12-31');
  assert.deepEqual([twice.forecasts.length, twice.skipped.length], [0, 1]);
});
