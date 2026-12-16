import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import {
  schools,
  getSchool,
  matchesSchool,
  schoolForUrl,
  schoolLocation,
  sourcesForSchool,
} from '../lib/schools.ts';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@/lib/env')
      return {
        url: 'data:text/javascript,export const siteEnv = () => ({ ADMIN_USER_IDS: "admin" });',
        shortCircuit: true,
      };
    if (specifier === '@/lib/db')
      return {
        url: 'data:text/javascript,export const database = () => globalThis.__schoolTestDb;',
        shortCircuit: true,
      };
    if (specifier.startsWith('@/lib/'))
      return next(
        new URL('../lib/' + specifier.slice(6) + '.ts', import.meta.url).href,
        context,
      );
    if (/^\.\/[\w-]+$/.test(specifier) && context.parentURL?.includes('/lib/'))
      return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { defaultsForSchool, supportedBoard, fetchHtml } =
  await import('../lib/boards.ts');
const { parseNotices, articleBody, detailLink } =
  await import('../lib/campus.ts');
const sourcesRoute = await import('../app/api/sources/route.ts');
const noticesRoute = await import('../app/api/notices/route.ts');
const knuUrl = 'https://swedu.knu.ac.kr/05_sub/01_sub.html';
const pnuUrl = 'https://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN095';

test('KNU stays the default; supported schools are searchable by name and alias', () => {
  assert.equal(getSchool(null).id, 'knu');
  assert.equal(getSchool('unknown'), undefined);
  assert.deepEqual(
    schools.filter((s) => matchesSchool(s, '부산 대')).map((s) => s.id),
    ['pnu'],
  );
  assert.deepEqual(
    schools.filter((s) => matchesSchool(s, 'pNu')).map((s) => s.id),
    ['pnu'],
  );
  assert.equal(schools.filter((s) => matchesSchool(s, '서울대')).length, 0);
  assert.equal(schools.filter((s) => matchesSchool(s, '')).length, 2);
});
test('school URL selection preserves the active view and can survive reload', () => {
  const location = schoolLocation(
    'https://campus.example/?school=knu#history',
    'pnu',
  );
  assert.equal(location, '/?school=pnu#history');
  assert.equal(
    getSchool(
      new URL(location, 'https://campus.example').searchParams.get('school'),
    ).id,
    'pnu',
  );
});
test('school hosts, source defaults and user sources stay isolated', () => {
  assert.equal(schoolForUrl(knuUrl).id, 'knu');
  assert.equal(schoolForUrl(pnuUrl).id, 'pnu');
  for (const bad of [
    'http://www.pusan.ac.kr/',
    'https://www.pusan.ac.kr.evil.example/',
    'https://127.0.0.1/',
    'https://user@www.pusan.ac.kr/',
    'https://www.pusan.ac.kr:8080/',
    'https://unknown.pusan.ac.kr/',
  ])
    assert.equal(schoolForUrl(bad), undefined);
  for (const school of schools) {
    assert.ok(
      defaultsForSchool(school.id).every((s) =>
        supportedBoard(s.url, school.id),
      ),
    );
    assert.ok(
      defaultsForSchool(school.id).every(
        (s) => schoolForUrl(s.url).id === school.id,
      ),
    );
  }
  assert.equal(supportedBoard(pnuUrl, 'knu'), false);
  assert.equal(supportedBoard(knuUrl, 'pnu'), false);
  assert.equal(
    supportedBoard(pnuUrl + '&mode=view&board_seq=1510885', 'pnu'),
    false,
  );
  assert.equal(supportedBoard(pnuUrl.replace('MN095', 'MN999'), 'pnu'), false);
  assert.deepEqual(
    sourcesForSchool([{ url: knuUrl }, { url: pnuUrl }], 'pnu'),
    [{ url: pnuUrl }],
  );
});
test('PNU dates, full attachment title and original article parameters are preserved', () => {
  const html = `<tr class="isnotice"><td class="subject"><a href="?mCode=MN095&amp;mode=view&amp;mgr_seq=3&amp;board_seq=1510885">2026학년도 장학생 모집 ...</a><img alt="'2026학년도 장학생 모집 안내'의 첨부파일"></td><td class="date">2026-09-04</td></tr>`;
  const result = parseNotices(html, '부산대 공지', pnuUrl);
  assert.equal(result.notices[0].title, '2026학년도 장학생 모집 안내');
  assert.equal(result.notices[0].date, '2026-09-04');
  assert.equal(result.notices[0].kind, '장학금');
  assert.equal(
    new URL(result.notices[0].url).searchParams.get('board_seq'),
    '1510885',
  );
  assert.deepEqual(result.rangeDates, []);
  assert.equal(detailLink(`<a href="${knuUrl}">`, pnuUrl), null);
  assert.equal(
    articleBody(
      '<nav>공통 메뉴</nav><div class="board-view-contents"><!-- <div>옛 본문</div> --><div>진짜 부산대 공지 본문</div></div><footer>개인정보</footer>',
    ),
    '진짜 부산대 공지 본문',
  );
});
test('cross-school redirects are rejected before contacting another school', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return new Response(null, { status: 302, headers: { Location: knuUrl } });
  };
  try {
    await assert.rejects(fetchHtml(pnuUrl), /허용되지 않은 이동 주소/);
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test('source endpoints scope reads, writes and deletes to the selected school', async () => {
  const rows = [
    { id: 1, name: '기존 경북대 게시판', url: knuUrl },
    { id: 2, name: '부산대 게시판', url: pnuUrl },
  ];
  let writes = 0;
  globalThis.__schoolTestDb = {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        async all() {
          return { results: rows };
        },
        async first() {
          return rows.find((r) => r.id === args[0]) || null;
        },
        async run() {
          writes++;
          assert.match(sql, /DELETE.*id=\? AND url=\?/);
          return { meta: { changes: 1 } };
        },
      };
    },
  };
  // Board changes require an administrator (ADMIN_USER_IDS=admin above).
  const request = (path, options = {}) =>
    new Request('https://campus.example' + path, {
      ...options,
      headers: { 'oai-authenticated-user-id': 'admin', ...(options.headers || {}) },
    });
  try {
    const knu = await (await sourcesRoute.GET(request('/api/sources'))).json();
    const pnu = await (
      await sourcesRoute.GET(request('/api/sources?school=pnu'))
    ).json();
    assert.deepEqual(
      knu.sources.map((s) => s.id),
      [1],
    );
    assert.deepEqual(
      pnu.sources.map((s) => s.id),
      [2],
    );
    assert.equal(
      (
        await sourcesRoute.POST(
          request('/api/sources?school=pnu', {
            method: 'POST',
            body: JSON.stringify({ name: '다른 학교', url: knuUrl }),
          }),
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await sourcesRoute.DELETE(
          request('/api/sources?school=pnu&id=1', { method: 'DELETE' }),
        )
      ).status,
      404,
    );
    assert.equal(writes, 0);
    assert.equal(
      (
        await sourcesRoute.DELETE(
          request('/api/sources?school=knu&id=1', { method: 'DELETE' }),
        )
      ).status,
      200,
    );
    assert.equal(writes, 1);
    assert.equal(
      (await sourcesRoute.GET(request('/api/sources?school=unknown'))).status,
      400,
    );
    assert.equal(
      (await noticesRoute.GET(request('/api/notices?school=unknown'))).status,
      400,
    );
  } finally {
    delete globalThis.__schoolTestDb;
  }
});
