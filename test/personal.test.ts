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
