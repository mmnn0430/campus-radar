import { todayKST } from './campus';
import type { Kind } from './classify';
import {
  parseWevityDetail,
  parseWevityList,
  wevityContest,
  WEVITY,
  type Contest,
} from './contests';

// Minimal D1 surface, so tests can pass an in-memory SQLite adapter.
export type DB = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta: { changes?: number; last_row_id?: number } }>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
    all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    first<T = Record<string, unknown>>(): Promise<T | null>;
    run(): Promise<{ meta: { changes?: number; last_row_id?: number } }>;
  };
};

type Row = {
  id: string;
  source: string;
  source_name: string;
  external_id: string;
  raw_title: string;
  title: string;
  series_key: string;
  edition: string | null;
  organizer: string | null;
  eligibility: string | null;
  restriction: string | null;
  fields: string | null;
  posted_at: string | null;
  apply_start: string | null;
  apply_end: string | null;
  url: string;
  apply_url: string | null;
  official: number;
  kind: string;
  reason: string;
  detail_checked: number;
  is_test: number;
  first_seen: string;
  last_seen: string;
};
export const fromRow = (r: Row): Contest & { firstSeen: string; detailChecked: boolean } => ({
  id: r.id,
  source: r.source as Contest['source'],
  sourceName: r.source_name,
  externalId: r.external_id,
  rawTitle: r.raw_title,
  title: r.title,
  seriesKey: r.series_key,
  edition: r.edition,
  organizer: r.organizer,
  eligibility: r.eligibility,
  restriction: r.restriction,
  fields: r.fields,
  postedAt: r.posted_at,
  applyStart: r.apply_start,
  applyEnd: r.apply_end,
  url: r.url,
  applyUrl: r.apply_url,
  official: !!r.official,
  kind: r.kind as Kind,
  reason: r.reason,
  test: !!r.is_test,
  firstSeen: r.first_seen,
  detailChecked: !!r.detail_checked,
});

export async function loadContests(db: DB, includeTest = false) {
  const r = await db
    .prepare(
      `SELECT * FROM contests ${includeTest ? '' : 'WHERE is_test=0'} ORDER BY id`,
    )
    .all<Row>();
  return r.results.map(fromRow);
}

// Detail fields are only overwritten by non-empty values, so a later listing
// pass never erases dates that a detail page provided.
export async function upsertContest(
  db: DB,
  c: Contest,
  now: string,
  opts: { detail?: boolean; createdBy?: string | null } = {},
) {
  await db
    .prepare(
      `INSERT INTO contests (id,source,source_name,external_id,raw_title,title,series_key,edition,organizer,eligibility,restriction,fields,posted_at,apply_start,apply_end,url,apply_url,official,kind,reason,detail_checked,is_test,created_by,first_seen,last_seen)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET
         raw_title=excluded.raw_title, title=excluded.title, series_key=excluded.series_key,
         edition=COALESCE(excluded.edition, contests.edition),
         organizer=COALESCE(excluded.organizer, contests.organizer),
         eligibility=COALESCE(excluded.eligibility, contests.eligibility),
         restriction=COALESCE(excluded.restriction, contests.restriction),
         fields=COALESCE(excluded.fields, contests.fields),
         posted_at=COALESCE(excluded.posted_at, contests.posted_at),
         apply_start=COALESCE(excluded.apply_start, contests.apply_start),
         apply_end=CASE WHEN excluded.detail_checked=1 OR contests.detail_checked=0 THEN COALESCE(excluded.apply_end, contests.apply_end) ELSE contests.apply_end END,
         apply_url=COALESCE(excluded.apply_url, contests.apply_url),
         official=MAX(excluded.official, contests.official),
         kind=excluded.kind, reason=excluded.reason,
         detail_checked=MAX(excluded.detail_checked, contests.detail_checked),
         last_seen=excluded.last_seen`,
    )
    .bind(
      c.id,
      c.source,
      c.sourceName,
      c.externalId,
      c.rawTitle,
      c.title,
      c.seriesKey,
      c.edition,
      c.organizer,
      c.eligibility,
      c.restriction,
      c.fields,
      c.postedAt,
      c.applyStart,
      c.applyEnd,
      c.url,
      c.applyUrl,
      c.official ? 1 : 0,
      c.kind,
      c.reason,
      opts.detail ? 1 : 0,
      c.test ? 1 : 0,
      opts.createdBy || null,
      now,
      now,
    )
    .run();
}

export async function getState(db: DB, key: string) {
  return (
    await db.prepare('SELECT value FROM app_state WHERE key=?').bind(key).first<{ value: string }>()
  )?.value;
}
export async function setState(db: DB, key: string, value: string) {
  await db
    .prepare(
      'INSERT INTO app_state (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    )
    .bind(key, value)
    .run();
}

export type Fetcher = (url: string) => Promise<string>;
// Only the listing site's own pages are requested; never arbitrary hosts.
export const wevityFetcher: Fetcher = async (url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== 'www.wevity.com')
    throw new Error('허용되지 않은 주소');
  const response = await fetch(u, {
    signal: AbortSignal.timeout(8000),
    headers: {
      'User-Agent': 'CampusRadar/3.0 (contest schedule reader; low-frequency)',
      Accept: 'text/html',
    },
    redirect: 'error',
  });
  if (!response.ok) throw new Error('위비티 응답 ' + response.status);
  const text = await response.text();
  if (text.length > 3_000_000) throw new Error('응답 크기 초과');
  return text;
};

const listUrl = (page: number, mode = '') =>
  `${WEVITY}?c=find&s=1&gub=1&gbn=list${mode ? '&mode=' + mode : ''}&gp=${page}`;

export type RunSummary = {
  source: string;
  ok: boolean;
  listed: number;
  saved: number;
  details: number;
  skippedNotContest: number;
  backfillPage: number | null;
  error: string | null;
};

// One bounded collection pass. Requests are sequential with a pause, at most
// ~30 per run, and runs are at least six hours apart (see shouldCollect).
export async function collectWevity(
  db: DB,
  fetcher: Fetcher = wevityFetcher,
  opts: {
    today?: string;
    now?: string;
    pause?: number;
    maxRequests?: number;
    backfillPages?: number;
  } = {},
): Promise<RunSummary> {
  const today = opts.today || todayKST();
  const now = opts.now || new Date().toISOString();
  const pause = opts.pause ?? 1500;
  let budget = opts.maxRequests ?? 30;
  const summary: RunSummary = {
    source: 'wevity',
    ok: false,
    listed: 0,
    saved: 0,
    details: 0,
    skippedNotContest: 0,
    backfillPage: null,
    error: null,
  };
  const get = async (url: string) => {
    if (budget-- <= 0) throw new Error('budget');
    if (pause) await new Promise((r) => setTimeout(r, pause));
    return fetcher(url);
  };
  const started = now;
  try {
    const pages: string[] = [listUrl(1), listUrl(2), listUrl(3), listUrl(1, 'end')];
    // Backfill closed contests a few pages per run until two years are covered.
    const cursor = Number((await getState(db, 'wevity_end_page')) || '2');
    const backfill = Array.from({ length: opts.backfillPages ?? 3 }, (_, i) => cursor + i);
    for (const p of backfill) pages.push(listUrl(p, 'end'));
    let oldest = today;
    for (const url of pages) {
      let html: string;
      try {
        html = await get(url);
      } catch (e) {
        if (String(e).includes('budget')) break;
        summary.error = String(e);
        continue;
      }
      const items = parseWevityList(html);
      summary.listed += items.length;
      for (const item of items) {
        const c = wevityContest(item, today);
        if (!c) {
          summary.skippedNotContest++;
          continue;
        }
        if (c.applyEnd && c.applyEnd < oldest && url.includes('mode=end')) oldest = c.applyEnd;
        await upsertContest(db, c, now);
        summary.saved++;
      }
    }
    const twoYearsAgo = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
    const next = oldest < twoYearsAgo ? 2 : cursor + backfill.length;
    await setState(db, 'wevity_end_page', String(next));
    summary.backfillPage = cursor;
    // Fill detail pages (dates, eligibility, organizer site) for open contests
    // first, then for history.
    const pending = await db
      .prepare(
        `SELECT * FROM contests WHERE source='wevity' AND detail_checked=0 AND is_test=0
         ORDER BY CASE WHEN apply_end IS NULL OR apply_end>=? THEN 0 ELSE 1 END, last_seen DESC LIMIT 40`,
      )
      .bind(today)
      .all<Row>();
    for (const row of pending.results) {
      let html: string;
      try {
        html = await get(row.url);
      } catch (e) {
        if (String(e).includes('budget')) break;
        continue;
      }
      const detail = parseWevityDetail(html);
      const c = wevityContest(
        {
          ix: row.external_id,
          title: row.raw_title,
          organizer: row.organizer,
          fields: row.fields,
          statusText: '',
          dday: null,
        },
        today,
        detail,
      );
      if (c) {
        await upsertContest(db, c, now, { detail: true });
        summary.details++;
      } else {
        await db
          .prepare('UPDATE contests SET detail_checked=1 WHERE id=?')
          .bind(row.id)
          .run();
      }
    }
    summary.ok = summary.listed > 0;
    if (!summary.ok && !summary.error) summary.error = '목록을 해석하지 못했습니다.';
  } catch (e) {
    summary.error = String(e);
  }
  await db
    .prepare(
      'INSERT INTO collection_runs (source,started_at,finished_at,ok,listed,saved,details,summary,error) VALUES (?,?,?,?,?,?,?,?,?)',
    )
    .bind(
      'wevity',
      started,
      new Date().toISOString(),
      summary.ok ? 1 : 0,
      summary.listed,
      summary.saved,
      summary.details,
      JSON.stringify(summary),
      summary.error,
    )
    .run();
  return summary;
}

export async function shouldCollect(db: DB, hours = 6, now = Date.now()) {
  const last = await db
    .prepare(
      "SELECT started_at FROM collection_runs WHERE source='wevity' ORDER BY id DESC LIMIT 1",
    )
    .first<{ started_at: string }>();
  return !last || now - +new Date(last.started_at) > hours * 3600_000;
}

export async function sourceReport(db: DB, today: string) {
  const runs = await db
    .prepare(
      "SELECT source,started_at,finished_at,ok,listed,saved,details,error FROM collection_runs ORDER BY id DESC LIMIT 5",
    )
    .all<{
      source: string;
      started_at: string;
      finished_at: string | null;
      ok: number;
      listed: number;
      saved: number;
      details: number;
      error: string | null;
    }>();
  const counts = await db
    .prepare(
      `SELECT source, kind, COUNT(*) AS n,
         SUM(CASE WHEN apply_end IS NULL OR apply_end>=? THEN 1 ELSE 0 END) AS open
       FROM contests WHERE is_test=0 GROUP BY source, kind`,
    )
    .bind(today)
    .all<{ source: string; kind: string; n: number; open: number }>();
  return { runs: runs.results, counts: counts.results };
}
