import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import {
  addPersonalSource, addSource, countOwned, getSource, init, listPostings, ownsSource, personalSources,
  releaseSource, resetDb, upsertPostings, visibleSources,
} from '../lib/db.ts';
import { isOwnerId, ownerOf } from '../lib/owner.ts';

const board = { name: '취업 공지', kind: 'html' as const, url: 'https://job.example.ac.kr/notice', category: 'career' as const, schoolId: 'knu', pageParam: null, pages: 3 };
const post = (sourceId: number, title: string) => ({
  sourceId, sourceName: '취업 공지', schoolId: 'knu', title, url: 'https://job.example.ac.kr/1', category: 'career' as const,
  seriesKey: title, postedAt: '2026-03-01', applyStart: null, applyEnd: null, organizer: null, followUp: false, manual: false,
});

test('a personal board and its postings show only to the people who connected it', async () => {
  await resetDb();
  const a = ownerOf('a'.repeat(43)), b = ownerOf('b'.repeat(43));
  const { id, already } = await addPersonalSource(a, board);
  assert.equal(already, null);
  await upsertPostings([post(id, '현장실습 모집')]);

  assert.deepEqual((await listPostings({ schoolId: 'knu', owner: a })).map((p) => p.title), ['현장실습 모집']);
  assert.equal((await listPostings({ schoolId: 'knu', owner: b })).length, 0);
  assert.equal((await listPostings({ schoolId: 'knu' })).length, 0);
  assert.equal((await visibleSources(b)).some((s) => s.id === id), false);
  assert.equal((await visibleSources(a)).find((s) => s.id === id)?.mine, true);
  assert.equal(await ownsSource(b, id), false);

  // A second person reuses the same board, so it is fetched once.
  const again = await addPersonalSource(b, { ...board, pages: 8 });
  assert.equal(again.id, id);
  assert.equal((await getSource(id))!.pages, 8);
  assert.equal((await personalSources())[0].owners, 2);
  assert.equal((await addPersonalSource(b, board)).already, 'mine');

  // The board goes away with its postings once nobody has it.
  await releaseSource(a, id);
  assert.ok(await getSource(id));
  await releaseSource(b, id);
  assert.equal(await getSource(id), null);
  assert.equal(await countOwned(b), 0);
  assert.equal((await listPostings({ owner: b })).length, 0);
});

test('shared boards need no personal copy, and an admin adding a personal board shares it', async () => {
  await resetDb();
  const a = ownerOf('c'.repeat(43));
  const shared = await addSource({ ...board, url: 'https://knu.example/shared' });
  assert.equal((await addPersonalSource(a, { ...board, url: 'https://knu.example/shared' })).already, 'shared');
  assert.equal(await countOwned(a), 0);

  const { id } = await addPersonalSource(a, board);
  assert.equal(await addSource(board), id);
  assert.equal((await getSource(id))!.shared, true);
  assert.notEqual(shared, id);
});

test('owner ids are hashes of the browser key and safe to put in a calendar link', () => {
  const id = ownerOf('k'.repeat(43));
  assert.ok(isOwnerId(id));
  assert.notEqual(id, 'k'.repeat(43));
  assert.equal(isOwnerId('../etc'), false);
});

test('a database from before personal boards gets the new column, with old boards shared', async () => {
  const c = createClient({ url: 'file::memory:' });
  await c.execute(`create table sources (id integer primary key, name text not null, kind text not null, url text not null,
    category text not null, school_id text, page_param text, pages integer not null default 1, enabled integer not null default 1,
    last_run_at text, last_status text, last_count integer, unique (url, school_id))`);
  await c.execute(`insert into sources (name, kind, url, category) values ('w', 'wevity', 'https://w', 'contest')`);
  await init(c);
  await init(c);
  assert.equal(Number((await c.execute('select shared from sources')).rows[0].shared), 1);
  c.close();
});

test('은 or 는 follows how the last letter is read', async () => {
  const { eunNeun } = await import('../lib/josa.ts');
  assert.equal(eunNeun('공고 등록'), '공고 등록은');
  assert.equal(eunNeun('링커리어'), '링커리어는');
  assert.equal(eunNeun('테스트 RSS'), '테스트 RSS는');
  assert.equal(eunNeun('Linkareer'), 'Linkareer은');
  assert.equal(eunNeun('2026'), '2026은');
});

test('ads, calls for children, staff hiring and school admin notices are filtered', async () => {
  const { noiseReason } = await import('../lib/relevance.ts');
  assert.equal(noiseReason('공모전 준비 중이라면? AI 교정 서비스 [교정의 신]과 함께!', 'contest'), '광고·홍보');
  assert.equal(noiseReason('제1회 하이니티 X 곽재선 문화재단 10대 청소년 작가상 공모전', 'contest'), '대학생 대상이 아님');
  assert.equal(noiseReason('그루터기 학습멘토링 같이에듀 7기 대학생 멘토 모집', 'activity'), null);
  assert.equal(noiseReason('2027 청소년·청년 정책 아이디어 공모전', 'contest'), null);
  assert.equal(noiseReason('2027학년도 공과대학 계약직 직원 채용 공고', 'career'), '교직원 채용');
  assert.equal(noiseReason('2027학년도 1학기 수강신청 안내', 'etc'), '학교 행정 공지');
  assert.equal(noiseReason('중앙도서관 동계 방학 운영시간 안내', 'etc'), '학교 행정 공지');
  assert.equal(noiseReason('2027학년도 1학기 국가장학금 1차 신청 안내', 'scholarship'), null);
  assert.equal(noiseReason('2027학년도 새내기 AI·SW 예비대학 참가 안내[학점인정]', 'etc'), null);
  assert.equal(noiseReason('한-스리랑카 수교 50주년 기념 로고 공모전', 'contest'), null);
});

test('a person’s own choices come first, then the admin’s, then the automatic filter', async () => {
  const { refine } = await import('../lib/refine.ts');
  const p = (title: string, seriesKey: string, category = 'contest' as const) => ({
    id: 0, sourceId: 1, sourceName: 's', schoolId: null, title, url: 'https://x', category, seriesKey,
    postedAt: '2026-01-01', applyStart: null, applyEnd: null, organizer: null, followUp: false, manual: false, upcoming: false, homeUrl: null, prize: null,
  });
  const list = [
    p('공모전 준비 중이라면? 교정 서비스와 함께!', 'ad'),
    p('대학생 사진 공모전', 'photo'),
    p('대학생 영상 공모전', 'video'),
    p('대학생 웹툰 공모전', 'toon'),
  ];
  const none = { mine: new Map(), everyone: new Map(), myWords: [], everyoneWords: [] };
  assert.deepEqual(refine(list, none).hidden.map((h) => h.why.reason), ['광고·홍보']);

  const r = refine(list, {
    mine: new Map([['ad', 'show' as const], ['photo', 'hide' as const]]),
    everyone: new Map([['toon', 'hide' as const]]),
    myWords: ['영상'],
    everyoneWords: [],
  });
  assert.deepEqual(r.kept.map((x) => x.seriesKey), ['ad']);
  assert.deepEqual(r.hidden.map((h) => [h.p.seriesKey, h.why.by]), [['photo', 'me'], ['video', 'me'], ['toon', 'admin']]);
});

test('a post seen again on a later page is updated, not added twice', async () => {
  const { resetDb, addSource, upsertPostings, listPostings } = await import('../lib/db.ts');
  await resetDb();
  const sid = await addSource({ name: '창업 공지', kind: 'html', url: 'https://iac.knu.ac.kr/changup/Board?menuId=M', category: 'career', schoolId: 'knu', pageParam: 'page', pages: 3 });
  const row = (page: number, title = 'KNU 창업 캠프 참가자 모집') => ({
    sourceId: sid, sourceName: '창업 공지', schoolId: 'knu', title, url: `https://iac.knu.ac.kr/changup/Board?menuId=M&mode=detl&nttId=NTT_1&page=${page}`,
    category: 'career' as const, seriesKey: 'knu 창업 캠프 참가자', postedAt: '2026-12-01', applyStart: null, applyEnd: null, organizer: null, followUp: false, manual: false,
  });
  assert.equal(await upsertPostings([row(1)]), 1);
  assert.equal(await upsertPostings([row(2)]), 0);
  assert.equal(await upsertPostings([row(2, 'KNU 창업 캠프 참가자 모집 (기간 연장)')]), 0);
  const all = await listPostings({});
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'KNU 창업 캠프 참가자 모집 (기간 연장)');
});

test('saved notices keep progress per browser, and keywords are per browser', async () => {
  const db = await import('../lib/db.ts');
  await db.resetDb();
  const a = ownerOf('a'.repeat(43)), b = ownerOf('b'.repeat(43));
  await db.save(a, { seriesKey: '버디 프로그램 참가자', schoolId: 'knu', title: '버디 프로그램 참가자 모집', url: 'https://x/1' });
  await db.save(a, { seriesKey: '버디 프로그램 참가자', schoolId: 'knu', title: '2027 버디 프로그램 참가자 모집', url: 'https://x/2' });
  await db.save(a, { seriesKey: '디자인 어워드', schoolId: null, title: '디자인 어워드', url: 'https://x/3' });
  await db.updateSaved(a, '버디 프로그램 참가자', 'knu', { status: 'preparing', memo: '자기소개서', due: '2027-01-10' });
  const mine = await db.savedFor(a);
  assert.equal(mine.length, 2);
  const buddy = mine.find((s) => s.schoolId === 'knu')!;
  assert.equal(buddy.title, '2027 버디 프로그램 참가자 모집');
  assert.equal(buddy.status, 'preparing');
  assert.equal(buddy.due, '2027-01-10');
  assert.equal(mine.find((s) => s.schoolId === null)!.status, 'interested');
  assert.equal((await db.savedFor(b)).length, 0);
  await db.unsave(a, '디자인 어워드', null);
  assert.equal(await db.countSaved(a), 1);
  await db.addInterest(a, '반도체');
  await db.addInterest(a, '반도체');
  assert.deepEqual(await db.interestsFor(a), ['반도체']);
  assert.deepEqual(await db.interestsFor(b), []);
});
