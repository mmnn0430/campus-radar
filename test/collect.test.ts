import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSource, getSource, listPostings, resetDb } from '../lib/db.ts';
import { collectSource } from '../lib/collect.ts';
import { addDays, todayKst } from '../lib/text.ts';

// A board whose page n holds notices from about n months ago; pages past `last` are empty.
const board = (last: number, monthsPerPage = 1) => {
  const asked: number[] = [];
  const fetcher = async (url: string) => {
    if (url.endsWith('/robots.txt')) return '';
    const n = Number(new URL(url).searchParams.get('page') || 1);
    asked.push(n);
    if (n > last) return '<table><tr><td>없음</td></tr></table>';
    const day = addDays(todayKst(), -30 * monthsPerPage * n);
    const rows = [1, 2].map((i) => `<tr><td><a href="/v?id=${n}-${i}">게시글 ${n}-${i} 공모전 안내</a></td><td>${day}</td></tr>`).join('');
    return `<table>${rows}</table>`;
  };
  return { fetcher, asked };
};
const src = (pages: number) => ({ name: 'b', kind: 'html' as const, url: 'https://board.example.ac.kr/list', category: 'contest' as const, schoolId: 'knu', pageParam: 'page', pages });

test('past pages are read once, then daily runs read only the first pages', async () => {
  await resetDb();
  const id = await addSource(src(10));
  const b = board(6);
  const r = await collectSource((await getSource(id))!, b.fetcher);
  assert.ok(r.ok, r.status);
  assert.deepEqual(b.asked, [1, 2, 3, 4, 5, 6, 7]); // stops at the first empty page
  assert.match(r.status, /지난 기록 다 읽음/);
  assert.equal((await listPostings()).length, 12);

  const again = board(6);
  await collectSource((await getSource(id))!, again.fetcher);
  assert.deepEqual(again.asked, [1, 2, 3]);
});

test('a long history continues where the last run stopped, and stops at four years', async () => {
  await resetDb();
  const id = await addSource(src(500));
  const first = board(400, 3); // three months per page: four years is about page 16
  const r = await collectSource((await getSource(id))!, first.fetcher, Date.now() + 60_000);
  assert.ok(r.ok, r.status);
  assert.equal(first.asked.at(-1), 17);
  assert.equal((await getSource(id))!.historyDone, true);
});

test('a run that runs out of time saves its place', async () => {
  await resetDb();
  const id = await addSource(src(40));
  const slow = board(40);
  // Only time for the first pages.
  await collectSource((await getSource(id))!, slow.fetcher, Date.now() + 6000);
  const s = (await getSource(id))!;
  assert.equal(s.historyDone, false);
  const next = board(40);
  await collectSource(s, next.fetcher, Date.now() + 11_000);
  assert.ok(next.asked.includes(s.backfillPage!), `resumed at ${s.backfillPage}: ${next.asked}`);
});
