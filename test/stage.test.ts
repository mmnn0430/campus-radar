import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastSeries } from '../lib/forecast.ts';
import { dedupePostings, postKey } from '../lib/dedupe.ts';
import { stageOf } from '../lib/stage.ts';
import type { Posting } from '../lib/db.ts';
import { classify, isFollowUp, seriesKey } from '../lib/text.ts';

let id = 0;
const p = (title: string, postedAt: string | null, extra: Partial<Posting> = {}): Posting => ({
  id: ++id, sourceId: 1, sourceName: '학교 공지', schoolId: 'knu', title, url: 'https://x/' + id,
  category: classify(title), seriesKey: seriesKey(title), postedAt, applyStart: null, applyEnd: null,
  organizer: null, followUp: isFollowUp(title), manual: false, upcoming: false, homeUrl: null, prize: null, ...extra,
});

test('results and administration are not calls (cases seen on the live site)', () => {
  for (const t of [
    '2026년도 3분기 제3차 경북대학교 산업안전보건위원회 회의 결과',
    '2025학년도 교육·연구 및 학생지도 비용 자체점검 결과 공개',
    '2026학년도 교육·연구 및 학생지도 비용 계획 등 공개',
    '2026학년도 학석사 통합연계과정 선발자 확정 안내',
    '2026년 제5차 경북대학교 대학평의원회 회의록 공개',
    '「경북대학교 학칙」 일부개정안 공고 및 의견조회 알림',
    '2027학년도 1학기 KNU 버디 프로그램 선발자 공고',
    '[진로탐색수업] 2026학년도 2학기 우수과제 선정 결과 및 상장 수령 안내',
    '2028학년도 1학기 외국대학 파견 교환학생 면접 일정 안내',
  ]) assert.notEqual(stageOf(t), 'call', t);
  assert.equal(stageOf('2026학년도 2학기 강의평가 실시 안내'), 'admin');
  assert.equal(stageOf('[진로탐색수업] 2026학년도 2학기 오리엔테이션 자료 게시'), 'info');
});

test('calls are calls, including extra rounds announced with results', () => {
  for (const t of [
    '[진로탐색수업] 2027학년도 1학기 참가자 모집 안내',
    '2027-2028 중국 정부초청 장학생 선발 안내',
    '2026학년도 진로취업 경력개발장학금제 신청 안내',
    '2027학년도 2학기 외국대학 파견 교환학생 모집 안내',
    '2027년 1학기 KNU Global Gateway Program 모집안내',
    '2026 장학생 선발 결과 및 추가 모집 안내',
    '반도체 공정 실무 교육생 모집',
  ]) assert.equal(stageOf(t), 'call', t);
});

test('recurring minutes on a school board are not forecast; recurring calls are', () => {
  const list = [
    p('2024년도 3분기 제3차 산업안전보건위원회 회의 결과', '2024-10-02'),
    p('2025년도 3분기 제4차 산업안전보건위원회 회의 결과', '2025-10-02'),
    p('2026년도 3분기 제3차 산업안전보건위원회 회의 결과', '2026-10-13'),
    p('2025학년도 2학기 강의평가 실시 안내', '2025-11-20'),
    p('2026학년도 2학기 강의평가 실시 안내', '2026-11-19'),
    p('2025 장학생 모집 안내', '2025-03-03'),
    p('2026 장학생 모집 안내', '2026-03-04'),
  ];
  const { forecasts } = forecastSeries(list, '2026-12-17');
  assert.deepEqual(forecasts.map((f) => f.lastTitle), ['2026 장학생 모집 안내']);
});

test('external contest boards keep titles without call words', () => {
  const ext = (t: string, end: string) => p(t, null, { schoolId: null, sourceName: '위비티', applyEnd: end });
  const { forecasts } = forecastSeries([ext('2025 대한민국 디자인 어워드', '2025-06-10'), ext('2026 대한민국 디자인 어워드', '2026-06-12')], '2026-12-17');
  assert.equal(forecasts.length, 1);
});

test('a window that just passed with nothing posted stays up as late', () => {
  const list = [p('2024 동계 어학연수 모집', '2024-11-20'), p('2025 동계 어학연수 모집', '2025-11-22')];
  const { forecasts } = forecastSeries(list, '2026-12-10');
  assert.equal(forecasts.length, 1);
  assert.equal(forecasts[0].late, true);
  assert.ok(forecasts[0].start.startsWith('2026-11'));
  const later = forecastSeries(list, '2027-01-20').forecasts[0];
  assert.equal(later.late, false);
  assert.ok(later.start.startsWith('2027-11'));
});

test('a renamed Wevity notice is one notice, the newest title wins', () => {
  const a = p('뱅크시 특별전 온느뮤지엄 서포터즈 모집', null, { schoolId: null, url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=viewok&ix=113004', applyEnd: '2027-01-10' });
  const b = p('미라 봉인된 신비 온느뮤지엄 서포터즈 모집 (내용수정)', null, { schoolId: null, url: 'https://www.wevity.com/?c=find&s=1&gub=2&gbn=viewok&ix=113004' });
  assert.equal(postKey(a.url), postKey(b.url));
  const out = dedupePostings([a, b, p('다른 공고', null)]);
  assert.equal(out.length, 2);
  assert.equal(out[0].title, b.title);
  assert.equal(out[0].applyEnd, '2027-01-10');
});

test('boards that link every row to the list page are left alone', () => {
  const rows = Array.from({ length: 10 }, (_, i) => p(`공지 ${i}`, '2026-12-01', { url: 'https://school.example/list.do?page=1' }));
  assert.equal(dedupePostings(rows).length, 10);
});

test('the same post read from different pages of its board has one key', () => {
  const a = 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/viewBtin.action?bbs_cde=1&btin.bbs_cde=1&btin.doc_no=1339101&btin.appl_no=000000&btin.page=1&btin.search_type=&btin.search_text=&popupDeco=&btin.note_div=row&menu_idx=67';
  const b = a.replace('btin.page=1', 'btin.page=3');
  assert.equal(postKey(a), postKey(b));
  assert.notEqual(postKey(a), postKey(a.replace('1339101', '1339102')));
  const c = 'https://iac.knu.ac.kr/changup/Board?menuId=MENU_CHANGUP0051&mode=detl&nttId=NTT_0000012912&page=1&searchTxt=&searchDiv=';
  assert.equal(postKey(c), postKey(c.replace('page=1', 'page=4')));
});

test('degree paperwork is not an opportunity (cases seen on the PR preview)', () => {
  for (const t of [
    '2027학년도 2학기 특수대학원 수료생 대상 무논문 석사학위 신청 안내',
    '[창업대체학점] 2027학년도 2학기 창업대체학점 인정제 신청 안내',
    '2027학년도 2학기 교직 적성 및 인성검사(1차) 신청 안내',
    '2027학년도 2학기 응급처치 및 심폐소생술 실습 신청 안내',
    '2027학년도 2학기 졸업자격인정 신청 안내',
    '2028학년도 1학기 복수전공 이수 대상자 선발 안내',
    '2028학년도 1학기 학석사 및 학석박사통합연계과정 신청 안내',
    '2028년 1월 자율(전공)학부 학과 선택 신청 안내',
  ]) assert.equal(stageOf(t), 'academic', t);
  assert.equal(stageOf('2027학년도 1학기 국가장학금 1차 신청 안내'), 'call');
  assert.equal(stageOf('2026 KNU 다양성 쇼츠 영상 공모전 참가 신청'), 'call');
});

test('graduates and degree holders can still be the audience of a call', () => {
  assert.equal(stageOf('졸업예정자 대상 기업 인턴 모집'), 'call');
  assert.equal(stageOf('석사 졸업생 연구원 채용 설명회 참가 신청'), 'call');
});
