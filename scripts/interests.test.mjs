import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@/lib/db')
      return {
        url: 'data:text/javascript,export const database = () => globalThis.__interestDb;',
        shortCircuit: true,
      };
    if (specifier.startsWith('@/lib/'))
      return next(
        new URL('../lib/' + specifier.slice(6) + '.ts', import.meta.url).href,
        context,
      );
    if (/^\.\/(campus|schools|interests|classify|forecast|contests)$/.test(specifier))
      return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { analyze } = await import('../lib/campus.ts');
const { validateKeywords, interestMatches, interestPredictions } =
  await import('../lib/interests.ts');
const route = await import('../app/api/interests/route.ts');
const notice = (
  date,
  title = '반도체 설계 장학생 모집',
  content = '',
) => ({
  date,
  title,
  content,
  source: '전자공학부',
  kind: '장학금',
  url: 'https://see.knu.ac.kr/content/board/notice.html?fidx=' + date,
});
const pattern = [notice('2024-10-05'), notice('2025-10-09')];

test('keywords are bounded, normalized and deduplicated', () => {
  assert.deepEqual(validateKeywords([' 반도체  설계 ', 'ＡＩ']), [
    '반도체 설계',
    'AI',
  ]);
  assert.deepEqual(validateKeywords([]), []);
  for (const value of [
    null,
    '반도체',
    ['a'],
    ['a'.repeat(31)],
    ['AI', 'ai'],
    ['반도체', '반도체'.normalize('NFD')],
    [1],
    ['반도체\n'],
    Array(6).fill('반도체'),
  ])
    assert.throws(() => validateKeywords(value));
});
test('title keywords filter the actual evidence-based forecast and keep its original links', () => {
  const result = analyze(
    [
      ...pattern,
      notice('2024-11-01', '로봇 제작 지원 장학생 모집'),
      notice('2025-11-05', '로봇 제작 지원 장학생 모집'),
    ],
    '2026-09-05',
  );
  const matching = interestPredictions(result.predictions, ['반도체']);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].predicted, '2026-10-05');
  const evidence = interestMatches(matching[0], ['반도체'])[0];
  assert.equal(evidence.field, 'title');
  assert.equal(evidence.url, pattern[1].url);
  assert.equal(evidence.date, '2025-10-09');
  assert.equal(
    interestPredictions(result.predictions, ['반도체', '로봇']).length,
    2,
  );
  assert.ok(result.predictions.includes(matching[0]));
});
test('confirmed article bodies can match a keyword absent from the title', () => {
  const history = [
    notice(
      '2024-10-05',
      '미래 공학 장학생 모집',
      '반도체 소자 설계 및 제작 활동',
    ),
    notice(
      '2025-10-05',
      '미래 공학 장학생 모집',
      '반도체 소자 설계 및 제작 활동',
    ),
  ];
  const predictions = analyze(history, '2026-09-05').predictions;
  const matches = interestMatches(predictions[0], ['반도체']);
  assert.equal(matches[0].field, 'content');
  assert.match(matches[0].excerpt, /반도체/);
  assert.equal(matches[0].url, history[1].url);
  assert.equal(interestPredictions(predictions, ['반도체']).length, 1);
});
test('board names and missing bodies never manufacture topic evidence', () => {
  const history = pattern.map((n) => ({
    ...n,
    source: '반도체학과',
    title: '학생 영상 장학생 모집',
  }));
  assert.equal(
    interestPredictions(analyze(history, '2026-09-05').predictions, ['반도체'])
      .length,
    0,
  );
});
test('a current post without the keyword still suppresses the matched annual event', () => {
  const title = '미래 공학 장학생 모집';
  const history = [
    notice('2024-10-05', title, '반도체 활동'),
    notice('2025-10-05', title, '반도체 활동'),
    notice('2026-09-01', title),
  ];
  assert.equal(
    interestPredictions(analyze(history, '2026-09-05').predictions, ['반도체'])
      .length,
    0,
  );
});
test('insufficient, too-old and out-of-horizon evidence never produces keyword forecasts', () => {
  for (const history of [
    [pattern[1]],
    [notice('2023-10-05'), pattern[1]],
    [notice('2024-12-20'), notice('2025-12-20')],
  ]) {
    assert.equal(
      interestPredictions(analyze(history, '2026-09-05').predictions, [
        '반도체',
      ]).length,
      0,
    );
  }
});
test('short Latin terms have word boundaries; punctuation and Korean remain literal', () => {
  const prediction = {
    ...analyze(pattern, '2026-09-05').predictions[0],
    history: [notice('2025-10-05', 'Training 및 C++ (AI) 장학생 모집')],
  };
  assert.equal(
    interestMatches(prediction, ['train', '.*', '<script>']).length,
    0,
  );
  assert.equal(interestMatches(prediction, ['ai', 'C++']).length, 2);
  prediction.history[0].title = 'Training 장학생 모집';
  assert.equal(interestMatches(prediction, ['AI']).length, 0);
});
test('body indexing and quoted excerpts remain bounded', () => {
  const result = analyze(
    pattern.map((n) => ({ ...n, content: '반도체 ' + '공학 '.repeat(8000) })),
    '2026-09-05',
  );
  assert.ok(
    result.predictions[0].history.every((n) => n.content.length <= 12000),
  );
  assert.ok(
    interestMatches(result.predictions[0], ['반도체'])[0].excerpt.length <= 142,
  );
  assert.ok(result.latest.every((n) => n.content === ''));
});

test('additive migration and endpoint persist preferences per account and school', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    readFileSync(
      new URL('../.openai/drizzle/0000_board_sources.sql', import.meta.url),
      'utf8',
    ),
  );
  db.prepare(
    'INSERT INTO board_sources(name,url,created_at) VALUES (?,?,?)',
  ).run(
    '기존 게시판',
    'https://see.knu.ac.kr/content/board/notice.html',
    '2026-09-05',
  );
  db.exec(
    readFileSync(
      new URL('../drizzle/0000_interest_preferences.sql', import.meta.url),
      'utf8',
    ),
  );
  globalThis.__interestDb = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        async first() {
          return stmt.get(...values) || null;
        },
        async run() {
          return stmt.run(...values);
        },
      };
    },
  };
  const request = (user = 'user-a', school = 'knu', keywords, extra = {}) =>
    new Request('https://campus.example/api/interests?school=' + school, {
      method: keywords === undefined ? 'GET' : 'PUT',
      headers: {
        ...(user ? { 'oai-authenticated-user-id': user } : {}),
        'Content-Type': 'application/json',
        ...extra,
      },
      ...(keywords === undefined
        ? {}
        : { body: JSON.stringify({ keywords, userId: 'user-b' }) }),
    });
  try {
    assert.equal((await route.GET(request(''))).status, 401);
    assert.equal((await route.PUT(request('', 'knu', ['반도체']))).status, 401);
    assert.equal((await route.GET(request('user-a', 'invalid'))).status, 400);
    assert.equal(
      (
        await route.PUT(
          request('user-a', 'knu', ['반도체'], {
            Origin: 'https://attacker.example',
          }),
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await route.PUT(
          request('user-a', 'knu', ['반도체'], {
            'Sec-Fetch-Site': 'cross-site',
          }),
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await route.PUT(
          request('user-a', 'knu', ['반도체'], {
            'Content-Type': 'text/plain',
          }),
        )
      ).status,
      415,
    );
    assert.equal(
      (
        await route.PUT(
          new Request('https://campus.example/api/interests', {
            method: 'PUT',
            headers: {
              'oai-authenticated-user-id': 'user-a',
              'Content-Type': 'application/json',
            },
            body: 'x'.repeat(4097),
          }),
        )
      ).status,
      413,
    );
    assert.equal(
      (
        await route.PUT(
          new Request('https://campus.example/api/interests', {
            method: 'PUT',
            headers: {
              'oai-authenticated-user-id': 'user-a',
              'Content-Type': 'application/json',
            },
            body: '{',
          }),
        )
      ).status,
      400,
    );
    assert.deepEqual((await (await route.GET(request())).json()).keywords, []);
    assert.equal(
      (await route.PUT(request('user-a', 'knu', ['반도체']))).status,
      200,
    );
    assert.equal(
      (await route.PUT(request('user-a', 'pnu', ['로봇']))).status,
      200,
    );
    assert.equal(
      (await route.PUT(request('user-b', 'knu', ['인공지능']))).status,
      200,
    );
    const saved = await route.GET(request());
    assert.match(saved.headers.get('Cache-Control'), /private, no-store/);
    assert.deepEqual((await saved.json()).keywords, ['반도체']);
    assert.deepEqual(
      (await (await route.GET(request('user-a', 'pnu'))).json()).keywords,
      ['로봇'],
    );
    assert.deepEqual(
      (await (await route.GET(request('user-b', 'knu'))).json()).keywords,
      ['인공지능'],
    );
    assert.equal(
      (await route.PUT(request('user-a', 'knu', ['a']))).status,
      400,
    );
    assert.deepEqual((await (await route.GET(request())).json()).keywords, [
      '반도체',
    ]);
    assert.equal((await route.PUT(request('user-a', 'knu', []))).status, 200);
    assert.deepEqual((await (await route.GET(request())).json()).keywords, []);
    assert.deepEqual(
      (await (await route.GET(request('user-b', 'knu'))).json()).keywords,
      ['인공지능'],
    );
    assert.equal(
      db.prepare('SELECT count(*) AS total FROM board_sources').get().total,
      1,
    );
    globalThis.__interestDb.prepare = () => {
      throw new Error('offline');
    };
    assert.equal((await route.GET(request())).status, 503);
    assert.equal(
      (await route.PUT(request('user-a', 'knu', ['반도체']))).status,
      503,
    );
  } finally {
    delete globalThis.__interestDb;
    db.close();
  }
});
