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
