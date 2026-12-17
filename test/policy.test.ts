import { test } from 'node:test';
import assert from 'node:assert/strict';
import { automationBlocked, robotsAllows } from '../lib/policy.ts';
import { blockHost, isHostBlocked, listPostings, resetDb, upsertPostings } from '../lib/db.ts';

test('robots.txt: star group, specific group, longest match, wildcards', () => {
  const txt = `User-agent: *\nDisallow: /admin\nAllow: /admin/public\nDisallow: /*.pdf$\n\nUser-agent: GPTBot\nDisallow: /`;
  assert.equal(robotsAllows(txt, '/board/list?page=2'), true);
  assert.equal(robotsAllows(txt, '/admin/x'), false);
  assert.equal(robotsAllows(txt, '/admin/public/notice'), true);
  assert.equal(robotsAllows(txt, '/files/a.pdf'), false);
  assert.equal(robotsAllows('User-agent: campusradar\nDisallow: /\n\nUser-agent: *\nAllow: /', '/x'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow:', '/x'), true);
});

test('sites whose terms forbid automation are refused', () => {
  assert.ok(automationBlocked('linkareer.com'));
  assert.ok(automationBlocked('www.linkareer.com'));
  assert.equal(automationBlocked('www.wevity.com'), null);
});

test('a removal request deletes what came from that site', async () => {
  await resetDb();
  const base = { sourceId: null, sourceName: 'x', schoolId: null, category: 'contest' as const, seriesKey: 'k', postedAt: '2026-01-01', applyStart: null, applyEnd: null, organizer: null, followUp: false, manual: true };
  await upsertPostings([
    { ...base, title: 'a', url: 'https://www.example.com/1' },
    { ...base, title: 'b', url: 'https://sub.example.com/2' },
    { ...base, title: 'c', url: 'https://other.org/3' },
  ]);
  assert.equal(await blockHost('www.example.com', 'owner asked'), 2);
  assert.deepEqual((await listPostings()).map((p) => p.title), ['c']);
  assert.ok(await isHostBlocked('news.example.com'));
});

test('adding the same board twice keeps one row, even without a school', async () => {
  const { addSource, listSources, resetDb } = await import('../lib/db.ts');
  await resetDb();
  const s = { name: 'w', kind: 'wevity' as const, url: 'https://www.wevity.com/x', category: 'contest' as const, schoolId: null, pageParam: 'gp', pages: 1 };
  const [a, b] = await Promise.all([addSource(s), addSource(s)]);
  assert.equal(a, b);
  assert.equal((await listSources()).length, 1);
});
