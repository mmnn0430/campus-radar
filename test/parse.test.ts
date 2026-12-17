import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseBoard, parseRss, parseWevity } from '../lib/parse.ts';

const fx = (n: string) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8');

test('wevity list: titles, organizer, deadline from D-day', () => {
  const items = parseWevity(fx('wevity-list.html'), '2026-12-17');
  assert.ok(items.length >= 3);
  const nong = items.find((i) => i.title.includes('농심천심'))!;
  assert.equal(nong.title, '농업가치 확산을 위한 농심천심 대학(원)생 논문 공모전');
  assert.equal(nong.organizer, '농업협동조합중앙회');
  assert.equal(nong.applyEnd, '2027-02-27');
  assert.match(nong.url, /ix=111899$/);
});

test('wevity closed list: D+ means already closed', () => {
  const items = parseWevity(fx('wevity-end.html'), '2026-12-17');
  const t = items.find((i) => i.title.includes('통일부'))!;
  assert.equal(t.applyEnd, '2026-08-29');
});

test('board list: picks the notice table, resolves links and dates', () => {
  const html = `<nav><ul><li><a href="/a">메뉴 항목 하나</a></li></ul></nav>
  <table><tbody>
   <tr><td>12</td><td class="subject"><a href="view.do?id=12">2026학년도 2학기 교내 장학생 선발 안내</a></td><td>2026.07.20</td></tr>
   <tr><td>11</td><td class="subject"><a href="view.do?id=11">제5회 SW 경진대회 참가팀 모집 (~3.15)</a></td><td>26-03-02</td></tr>
   <tr><td>10</td><td class="subject"><a href="javascript:void(0)" onclick="doRead('1','2','3','4')">국제처 교환학생 파견 모집</a></td><td>2026/02/10</td></tr>
  </tbody></table>`;
  const items = parseBoard(html, 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=1&menu_idx=67', '2026-12-17');
  assert.equal(items.length, 3);
  assert.equal(items[0].url, 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/view.do?id=12');
  assert.equal(items[1].postedAt, '2026-03-02');
  assert.match(items[2].url, /viewBtin\.action\?btin\.doc_no=1/);
});

test('rss feed', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
   <item><title>2027 해외 인턴십 모집</title><link>https://example.ac.kr/1</link><pubDate>Mon, 02 Mar 2026 01:00:00 GMT</pubDate></item>
  </channel></rss>`;
  assert.deepEqual(parseRss(xml), [{ title: '2027 해외 인턴십 모집', url: 'https://example.ac.kr/1', postedAt: '2026-03-02' }]);
});

test('real KNU notice board rows (captured 2026-12-17)', () => {
  const items = parseBoard(fx('knu-notice-rows.html'), 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=1&menu_idx=67', '2026-12-17');
  assert.equal(items.length, 3);
  assert.equal(items[2].title, '2027학년도 1학기 국가장학금 1차 신청 안내');
  assert.equal(items[2].postedAt, '2026-11-24');
  assert.match(items[2].url, /^https:\/\/www\.knu\.ac\.kr\/wbbs\/wbbs\/bbs\/btin\/viewBtin\.action\?.*doc_no=1338841/);
});
