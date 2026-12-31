// Storage on libSQL: a local SQLite file by default, or a Turso database when
// TURSO_DATABASE_URL is set (needed on hosts that wipe their disk, like Vercel).
import { createClient, type Client, type InStatement } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { isNamedPost, postKey } from './dedupe.ts';
import type { Category } from './text.ts';
export type SourceKind = 'rss' | 'html' | 'wevity';
export type Source = {
  id: number;
  name: string;
  kind: SourceKind;
  url: string;
  category: Category;
  schoolId: string | null;
  pageParam: string | null;
  pages: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastCount: number | null;
  /** false: someone connected it for themselves; only they (and the admin) see it. */
  shared: boolean;
  /** Next page to read while filling in past notices. */
  backfillPage: number | null;
  /** All past pages (up to `pages`) have been read once; daily runs read only the first few. */
  historyDone: boolean;
};
export type Posting = {
  id: number;
  sourceId: number | null;
  sourceName: string;
  schoolId: string | null;
  title: string;
  url: string;
  category: Category;
  seriesKey: string;
  postedAt: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  organizer: string | null;
  followUp: boolean;
  manual: boolean;
  /** The list said applications have not opened yet when it was last read. */
  upcoming: boolean;
  /** The contest's own page and prize, read from the list site's notice (institution contests only). */
  homeUrl: string | null;
  prize: string | null;
};

const SCHEMA = `
create table if not exists sources (
  id integer primary key,
  name text not null,
  kind text not null,
  url text not null,
  category text not null,
  school_id text,
  page_param text,
  pages integer not null default 1,
  enabled integer not null default 1,
  last_run_at text,
  last_status text,
  last_count integer,
  unique (url, school_id)
);
create table if not exists postings (
  id integer primary key,
  source_id integer references sources(id) on delete cascade,
  source_name text not null,
  school_id text,
  title text not null,
  url text not null,
  category text not null,
  series_key text not null,
  posted_at text,
  apply_start text,
  apply_end text,
  organizer text,
  follow_up integer not null default 0,
  manual integer not null default 0,
  created_at text not null default (datetime('now')),
  unique (source_id, url, title)
);
-- Titles a notice had before its board edited it.
create table if not exists posting_changes (
  posting_id integer not null references postings(id) on delete cascade,
  old_title text not null,
  new_title text not null,
  changed_at text not null default (datetime('now'))
);
create table if not exists blocked_hosts (
  host text primary key,
  reason text not null,
  created_at text not null default (datetime('now'))
);
-- Serverless instances can race on first start; keep one row per board.
delete from sources where id not in (select min(id) from sources group by url, ifnull(school_id, ''));
create unique index if not exists sources_url_school on sources(url, ifnull(school_id, ''));
create table if not exists source_owners (
  source_id integer not null references sources(id) on delete cascade,
  owner text not null,
  created_at text not null default (datetime('now')),
  primary key (source_id, owner)
);
create index if not exists source_owners_owner on source_owners(owner);
-- What a person (or '*' for everyone, set by the admin) chose to hide or bring back.
create table if not exists posting_marks (
  owner text not null,
  series_key text not null,
  mark text not null check (mark in ('hide', 'show')),
  created_at text not null default (datetime('now')),
  primary key (owner, series_key)
);
create table if not exists muted_words (
  owner text not null,
  word text not null,
  created_at text not null default (datetime('now')),
  primary key (owner, word)
);
-- Notices a person keeps track of, by series so a forecast carries over to
-- the real notice when it is posted. school_id is '' for external boards.
create table if not exists saved (
  owner text not null,
  series_key text not null,
  school_id text not null default '',
  title text not null,
  url text not null,
  status text not null default 'interested',
  memo text not null default '',
  due text,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  primary key (owner, series_key, school_id)
);
-- Words a person wants to hear about (반도체, 삼성전자...).
create table if not exists interests (
  owner text not null,
  word text not null,
  created_at text not null default (datetime('now')),
  primary key (owner, word)
);
-- Small facts about the data itself, like which version of the contest list keyed it.
create table if not exists meta (
  key text primary key,
  value text not null
);
create index if not exists postings_url on postings(url);
create index if not exists postings_apply_end on postings(apply_end);
create index if not exists postings_series on postings(series_key);
create index if not exists postings_school on postings(school_id);
`;


let client: Client | null = null;
let ready: Promise<void> | null = null;

function makeClient(url?: string) {
  url ??= process.env.TURSO_DATABASE_URL || 'file:' + (process.env.DATABASE_PATH || 'data/campus-radar.db');
  if (url.startsWith('file:') && url !== 'file::memory:') mkdirSync(dirname(url.slice(5)), { recursive: true });
  return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
}
/** Tables, plus columns added after the first release. */
export async function init(c: Client) {
  await c.executeMultiple(SCHEMA);
  const add = async (table: string, columns: Record<string, string>) => {
    const have = (await c.execute(`pragma table_info(${table})`)).rows.map((r) => String(r.name));
    for (const [name, type] of Object.entries(columns)) {
      if (have.includes(name)) continue;
      try {
        await c.execute(`alter table ${table} add column ${name} ${type}`);
      } catch (e) {
        // Two instances starting at once: the other one added it first.
        if (!/duplicate column/i.test((e as Error).message)) throw e;
      }
    }
  };
  await add('sources', {
    // Boards that existed before personal boards were all shared.
    shared: 'integer not null default 1',
    backfill_page: 'integer',
    history_done: 'integer not null default 0',
  });
  await add('postings', {
    upcoming: 'integer not null default 0',
    home_url: 'text',
    prize: 'text',
    // When the notice's own page was read for its application period.
    detail_at: 'text',
  });
}
/** The database, with tables created on first use. */
export async function db(): Promise<Client> {
  client ??= makeClient();
  ready ??= init(client).catch((e) => {
    ready = null; // a passing failure must not break this instance for good
    throw e;
  });
  await ready;
  return client;
}
/** For tests: start over with a fresh in-memory database. */
export async function resetDb() {
  client?.close();
  client = makeClient('file::memory:');
  ready = init(client);
  await ready;
}
/** The same post read from another page of its board has the same key. */
const linkKey = (url: string) => postKey(url) ?? url;
const q = async (sql: string, args: (string | number | null)[] = []) => (await db()).execute({ sql, args });

type Row = Record<string, unknown>;
const toSource = (r: Row): Source => ({
  id: Number(r.id),
  name: String(r.name),
  kind: r.kind as SourceKind,
  url: String(r.url),
  category: r.category as Category,
  schoolId: (r.school_id as string) ?? null,
  pageParam: (r.page_param as string) ?? null,
  pages: Number(r.pages),
  enabled: !!r.enabled,
  lastRunAt: (r.last_run_at as string) ?? null,
  lastStatus: (r.last_status as string) ?? null,
  lastCount: r.last_count == null ? null : Number(r.last_count),
  shared: r.shared == null ? true : !!r.shared,
  backfillPage: r.backfill_page == null ? null : Number(r.backfill_page),
  historyDone: !!r.history_done,
});
const toPosting = (r: Row): Posting => ({
  id: Number(r.id),
  sourceId: r.source_id == null ? null : Number(r.source_id),
  sourceName: String(r.source_name),
  schoolId: (r.school_id as string) ?? null,
  title: String(r.title),
  url: String(r.url),
  category: r.category as Category,
  seriesKey: String(r.series_key),
  postedAt: (r.posted_at as string) ?? null,
  applyStart: (r.apply_start as string) ?? null,
  applyEnd: (r.apply_end as string) ?? null,
  organizer: (r.organizer as string) ?? null,
  followUp: !!r.follow_up,
  manual: !!r.manual,
  upcoming: !!r.upcoming,
  homeUrl: (r.home_url as string) ?? null,
  prize: (r.prize as string) ?? null,
});

export async function listSources(): Promise<Source[]> {
  return (await q('select * from sources order by school_id is not null, school_id, id')).rows.map((r) => toSource(r as Row));
}
/** Boards one person sees: every shared board plus the ones they connected. */
export async function visibleSources(owner: string | null): Promise<(Source & { mine: boolean; owners: number })[]> {
  const rows = (await q(
    `select s.*, (select count(*) from source_owners o where o.source_id = s.id) as owners,
       exists (select 1 from source_owners o where o.source_id = s.id and o.owner = ?) as mine
     from sources s order by s.school_id is not null, s.school_id, s.id`,
    [owner ?? ''],
  )).rows;
  return rows
    .map((r) => ({ ...toSource(r as Row), mine: !!r.mine, owners: Number(r.owners) }))
    .filter((s) => s.shared || s.mine);
}
/** Every board nobody shares with everyone yet, for the admin. */
export async function personalSources() {
  return (await q(
    `select s.*, (select count(*) from source_owners o where o.source_id = s.id) as owners
     from sources s where s.shared = 0 order by s.id desc`,
  )).rows.map((r) => ({ ...toSource(r as Row), owners: Number(r.owners) }));
}
export async function countOwned(owner: string) {
  return Number((await q('select count(*) as n from source_owners where owner = ?', [owner])).rows[0].n);
}
export async function countPersonal() {
  return Number((await q('select count(*) as n from sources where shared = 0')).rows[0].n);
}
/**
 * Connects a board for one person. A board that is already shared needs
 * nothing; one someone else connected is reused, so it is fetched once.
 */
export async function addPersonalSource(owner: string, s: NewSource) {
  await q(
    `insert or ignore into sources (name, kind, url, category, school_id, page_param, pages, shared) values (?, ?, ?, ?, ?, ?, ?, 0)`,
    [s.name, s.kind, s.url, s.category, s.schoolId, s.pageParam, s.pages],
  );
  const row = (await q('select id, shared, pages from sources where url = ? and school_id is ?', [s.url, s.schoolId])).rows[0];
  const id = Number(row.id);
  if (row.shared) return { id, already: 'shared' as const };
  const had = (await q('select 1 from source_owners where source_id = ? and owner = ?', [id, owner])).rows.length > 0;
  await (await db()).batch(
    [
      { sql: 'insert or ignore into source_owners (source_id, owner) values (?, ?)', args: [id, owner] },
      // Read as many pages as the person who asked for most.
      { sql: 'update sources set history_done = case when pages < ? then 0 else history_done end, pages = max(pages, ?), enabled = 1 where id = ?', args: [s.pages, s.pages, id] },
    ],
    'write',
  );
  return { id, already: had ? ('mine' as const) : null };
}
export async function ownsSource(owner: string | null, id: number) {
  if (!owner) return false;
  return (await q('select 1 from source_owners where source_id = ? and owner = ?', [id, owner])).rows.length > 0;
}
/** Takes a personal board off one person's list; the board goes when nobody is left. */
export async function releaseSource(owner: string, id: number) {
  await q('delete from source_owners where source_id = ? and owner = ?', [id, owner]);
  const left = Number((await q('select count(*) as n from source_owners where source_id = ?', [id])).rows[0].n);
  const row = (await q('select shared from sources where id = ?', [id])).rows[0];
  if (row && !row.shared && left === 0) await removeSource(id);
}
/** Makes a personal board visible to everyone (admin). */
export async function shareSource(id: number) {
  await q('update sources set shared = 1 where id = ?', [id]);
}
export async function getSource(id: number) {
  const r = (await q('select * from sources where id = ?', [id])).rows[0];
  return r ? toSource(r as Row) : null;
}
export type NewSource = Omit<Source, 'id' | 'lastRunAt' | 'lastStatus' | 'lastCount' | 'enabled' | 'shared' | 'backfillPage' | 'historyDone'>;
export async function addSource(s: NewSource) {
  await q(
    `insert or ignore into sources (name, kind, url, category, school_id, page_param, pages) values (?, ?, ?, ?, ?, ?, ?)`,
    [s.name, s.kind, s.url, s.category, s.schoolId, s.pageParam, s.pages],
  );
  const row = (await q('select id, shared from sources where url = ? and school_id is ?', [s.url, s.schoolId])).rows[0];
  // An admin adding a board someone connected for themselves shares it.
  if (!row.shared) await shareSource(Number(row.id));
  return Number(row.id);
}
export async function removeSource(id: number) {
  await (await db()).batch(
    [
      { sql: 'delete from postings where source_id = ?', args: [id] },
      { sql: 'delete from source_owners where source_id = ?', args: [id] },
      { sql: 'delete from sources where id = ?', args: [id] },
    ],
    'write',
  );
}
export async function setSourceEnabled(id: number, enabled: boolean) {
  await q('update sources set enabled = ? where id = ?', [enabled ? 1 : 0, id]);
}
/** Where reading past pages got to; null with done once every page was read. */
export async function recordHistory(id: number, nextPage: number | null, done: boolean) {
  await q('update sources set backfill_page = ?, history_done = ? where id = ?', [nextPage, done ? 1 : 0, id]);
}
/** Reads deeper on a board: past pages are read again from where they stopped. */
export async function setDepth(id: number, pages: number) {
  await q('update sources set pages = ?, history_done = 0 where id = ? and pages < ?', [pages, id, pages]);
}
/** What the last history read did, without counting as a check for new notices. */
export async function recordStatus(id: number, status: string) {
  await q('update sources set last_status = ? where id = ?', [status, id]);
}
export async function recordRun(id: number, status: string, count: number | null) {
  await q('update sources set last_run_at = ?, last_status = ?, last_count = ? where id = ?', [new Date().toISOString(), status, count, id]);
}

export type NewPosting = Omit<Posting, 'id' | 'upcoming' | 'homeUrl' | 'prize'> & { upcoming?: boolean };
/** Inserts or refreshes postings in one batch; returns how many were new. */
export async function upsertPostings(all: NewPosting[]) {
  if (!all.length) return 0;
  // The same contest sits on several lists of one site (all, government,
  // closed...). Where the link names the post, those lists share one row.
  const named = all.filter((p) => p.sourceId !== null && isNamedPost(p.url));
  const items = all.filter((p) => !named.includes(p));
  let added = named.length ? await upsertNamed(named) : 0;
  if (!items.length) return added;
  const sourceIds = [...new Set(items.map((p) => p.sourceId))];
  const known = new Map<string, number>();
  // Rows by link, to spot a notice whose title the board edited.
  const byLink = new Map<string, { id: number; title: string }[]>();
  for (const sid of sourceIds)
    for (const r of (await q('select id, url, title from postings where source_id is ?', [sid])).rows) {
      known.set(`${sid}\u001f${linkKey(String(r.url))}\u001f${r.title}`, Number(r.id));
      const lk = `${sid}\u001f${linkKey(String(r.url))}`;
      if (!byLink.has(lk)) byLink.set(lk, []);
      byLink.get(lk)!.push({ id: Number(r.id), title: String(r.title) });
    }
  const linkUses = new Map<string, number>();
  for (const p of items) {
    const lk = `${p.sourceId}\u001f${linkKey(p.url)}`;
    linkUses.set(lk, (linkUses.get(lk) ?? 0) + 1);
  }
  const stmts: InStatement[] = [];
  for (const p of items) {
    const key = `${p.sourceId}\u001f${linkKey(p.url)}\u001f${p.title}`;
    let id = known.get(key);
    const lk = `${p.sourceId}\u001f${linkKey(p.url)}`;
    const same = byLink.get(lk);
    // One row and one incoming item for a link that names a post: the board renamed it.
    if (id === undefined && same?.length === 1 && linkUses.get(lk) === 1 && postKey(p.url)) {
      id = same[0].id;
      known.set(key, id);
      stmts.push({ sql: 'insert into posting_changes (posting_id, old_title, new_title) values (?, ?, ?)', args: [id, same[0].title, p.title] });
      stmts.push({ sql: 'update postings set title = ? where id = ?', args: [p.title, id] });
    }
    if (id !== undefined) {
      stmts.push({
        sql: `update postings set category = ?, series_key = ?, posted_at = coalesce(?, posted_at), apply_start = coalesce(?, apply_start),
                apply_end = coalesce(?, apply_end), organizer = coalesce(?, organizer), follow_up = ? where id = ?`,
        args: [p.category, p.seriesKey, p.postedAt, p.applyStart, p.applyEnd, p.organizer, p.followUp ? 1 : 0, id],
      });
    } else {
      known.set(key, -1);
      stmts.push({
        sql: `insert into postings (source_id, source_name, school_id, title, url, category, series_key,
                posted_at, apply_start, apply_end, organizer, follow_up, manual) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [p.sourceId, p.sourceName, p.schoolId, p.title, p.url, p.category, p.seriesKey,
          p.postedAt, p.applyStart, p.applyEnd, p.organizer, p.followUp ? 1 : 0, p.manual ? 1 : 0],
      });
      added++;
    }
  }
  await (await db()).batch(stmts, 'write');
  return added;
}
/** Rows for links that name one post: one row per post, whichever shared list it was read from. */
async function upsertNamed(items: NewPosting[]) {
  // Later items are the fresher read of the same post.
  const byKey = new Map(items.map((p) => [postKey(p.url)!, p]));
  const mine = [...new Set(items.map((p) => p.sourceId!))];
  const rows = new Map<string, { id: number; title: string }>();
  const urls = [...byKey.values()].map((p) => p.url);
  for (let i = 0; i < urls.length; i += 200) {
    const part = urls.slice(i, i + 200);
    const marks = (n: number) => Array(n).fill('?').join(',');
    // A row from someone's personal board stays theirs. The newest row wins, as it is the one shown.
    for (const r of (await q(
      `select p.id, p.url, p.title from postings p join sources s on s.id = p.source_id
       where p.url in (${marks(part.length)}) and (s.shared = 1 or s.id in (${marks(mine.length)})) order by p.id`,
      [...part, ...mine],
    )).rows)
      rows.set(postKey(String(r.url))!, { id: Number(r.id), title: String(r.title) });
  }
  const stmts: InStatement[] = [];
  let added = 0;
  for (const [key, p] of byKey) {
    const old = rows.get(key);
    if (!old) {
      stmts.push({
        sql: `insert into postings (source_id, source_name, school_id, title, url, category, series_key,
                posted_at, apply_start, apply_end, organizer, follow_up, manual, upcoming) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [p.sourceId, p.sourceName, p.schoolId, p.title, p.url, p.category, p.seriesKey, p.postedAt, p.applyStart, p.applyEnd,
          p.organizer, p.followUp ? 1 : 0, p.manual ? 1 : 0, p.upcoming ? 1 : 0],
      });
      added++;
      continue;
    }
    if (old.title !== p.title)
      stmts.push({ sql: 'insert into posting_changes (posting_id, old_title, new_title) values (?, ?, ?)', args: [old.id, old.title, p.title] });
    stmts.push({
      sql: `update postings set title = ?, category = ?, series_key = ?, posted_at = coalesce(?, posted_at), apply_start = coalesce(?, apply_start),
              apply_end = coalesce(?, apply_end), organizer = coalesce(?, organizer), follow_up = ?, upcoming = ? where id = ?`,
      args: [p.title, p.category, p.seriesKey, p.postedAt, p.applyStart, p.applyEnd, p.organizer, p.followUp ? 1 : 0, p.upcoming ? 1 : 0, old.id],
    });
  }
  await (await db()).batch(stmts, 'write');
  return added;
}

/**
 * Notices whose own page has not been read for its application period yet:
 * those open now, or those of contests that come back every year (open again or not).
 */
export async function withoutPeriod(which: 'open' | 'repeating', today: string): Promise<Posting[]> {
  const rows = await q(
    `select * from postings where detail_at is null and url like 'https://www.wevity.com/%' and
       source_id in (select id from sources where shared = 1 and enabled = 1) and
       ${which === 'open' ? 'organizer is not null and apply_end >= ?' : `id in (${REPEATING})`}
     order by apply_end ${which === 'open' ? 'asc' : 'desc'}`,
    which === 'open' ? [today] : [],
  );
  return rows.rows.map((r) => toPosting(r as Row));
}
/** Saves the application period a notice states. Nulls mean the page did not say; it is not asked again. */
export async function recordPeriod(id: number, v: { applyStart: string | null; applyEnd: string | null; homeUrl: string | null; prize: string | null }) {
  await q(
    `update postings set apply_start = coalesce(?, apply_start), apply_end = coalesce(?, apply_end), home_url = ?, prize = ?, detail_at = ? where id = ?`,
    [v.applyStart, v.applyEnd, v.homeUrl, v.prize, new Date().toISOString(), id],
  );
}

const WHEN = 'coalesce(apply_start, posted_at, apply_end)';
/**
 * Notices of series whose dates span at least nine months: the least a yearly
 * forecast needs. From the earliest opening to the latest closing day, because
 * one year may have both and another only the closing day.
 */
const REPEATING = `select p2.id from postings p2 join (
    select ifnull(school_id, '') s, series_key k from postings where ${WHEN} is not null
    group by 1, 2 having julianday(max(coalesce(apply_end, posted_at, apply_start))) - julianday(min(${WHEN})) >= 270
  ) r on r.s = ifnull(p2.school_id, '') and r.k = p2.series_key`;
const SHARED = '(source_id is null or source_id in (select id from sources where shared = 1))';
const FOR_SCHOOL = '(school_id is null or school_id = ?)';

/**
 * What the pages are built from: calls still open, and notices seen in more
 * than one year. The rest of the archive (most of it) only answers searches.
 * `single` adds series that need just one row, like the listed contests.
 */
export async function listCurrent(schoolId: string | null, today: string, single = ''): Promise<Posting[]> {
  return (await q(
    `select * from postings where ${SHARED} and ${FOR_SCHOOL} and (apply_end >= ? or id in (${REPEATING}) or (? <> '' and series_key like ? || '%'))
     order by ${WHEN} desc`,
    [schoolId, today, single, single],
  )).rows.map((r) => toPosting(r as Row));
}
/** How many notices everyone can see, for the "N건 중" line. */
export async function countShared(schoolId: string | null) {
  return Number((await q(`select count(*) n from (select distinct url, title from postings where ${SHARED} and ${FOR_SCHOOL})`, [schoolId])).rows[0].n);
}
/** Past and present notices containing every word, newest first. */
export async function searchShared(schoolId: string | null, words: string[], limit = 60): Promise<Posting[]> {
  if (!words.length) return [];
  const like = words.map((w) => `%${w.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
  return (await q(
    `select * from postings where ${SHARED} and ${FOR_SCHOOL}
       and ${words.map(() => `(title || ' ' || ifnull(organizer, '') || ' ' || source_name) like ? escape '\\'`).join(' and ')}
     order by coalesce(posted_at, apply_end, apply_start) desc limit ${limit}`,
    [schoolId, ...like],
  )).rows.map((r) => toPosting(r as Row));
}

export async function getMeta(key: string) {
  const r = (await q('select value from meta where key = ?', [key])).rows[0];
  return r ? String(r.value) : null;
}
export async function setMeta(key: string, value: string) {
  await q('insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value', [key, value]);
}
/**
 * Keys used to keep their spaces. Takes them out of every table, in SQL: it runs
 * on a page request, too soon for thousands of single updates. Where a person saved
 * both spellings the two become one, unless they wrote something on the second.
 */
async function squashKeys() {
  const spaced = "instr(series_key, ' ') > 0";
  const squashed = "series_key = replace(series_key, ' ', '')";
  await (await db()).batch(
    [
      `update postings set ${squashed} where ${spaced}`,
      `update or ignore saved set ${squashed} where ${spaced}`,
      `delete from saved where ${spaced} and memo = '' and due is null and status = 'interested'`,
      `update or ignore posting_marks set ${squashed} where ${spaced}`,
      `delete from posting_marks where ${spaced}`,
    ],
    'write',
  );
}

/**
 * Works out the key of every external notice again, and moves what people
 * saved or hid along with it, after the list of contests or the key rules changed.
 */
export async function rekey(keyOf: (title: string) => string, movedKey: (oldKey: string) => string | null) {
  await squashKeys();
  const stmts: InStatement[] = [];
  for (const r of (await q('select id, title, series_key from postings where school_id is null')).rows) {
    const k = keyOf(String(r.title));
    if (k !== r.series_key) stmts.push({ sql: 'update postings set series_key = ? where id = ?', args: [k, Number(r.id)] });
  }
  for (const [table, where] of [['saved', " and school_id = ''"], ['posting_marks', '']] as const)
    for (const r of (await q(`select distinct series_key from ${table} where 1 = 1${where}`)).rows) {
      const old = String(r.series_key);
      const k = movedKey(old);
      if (!k || k === old) continue;
      stmts.push({ sql: `update or ignore ${table} set series_key = ? where series_key = ?${where}`, args: [k, old] });
      stmts.push({ sql: `delete from ${table} where series_key = ?${where}`, args: [old] });
    }
  if (stmts.length) await (await db()).batch(stmts, 'write');
  return stmts.length;
}

export async function listPostings(filter: { schoolId?: string | null; seriesKey?: string; owner?: string | null } = {}): Promise<Posting[]> {
  // Postings from personal boards show only to the people who connected them.
  const where: string[] = [
    `(source_id is null or source_id in (select id from sources where shared = 1)
      or source_id in (select source_id from source_owners where owner = ?))`,
  ];
  const args: (string | null)[] = [filter.owner ?? ''];
  if (filter.seriesKey) {
    where.push('series_key = ?');
    args.push(filter.seriesKey);
  }
  if (filter.schoolId !== undefined) {
    // Postings from external sources show for everyone; school postings only for that school.
    where.push('(school_id is null or school_id = ?)');
    args.push(filter.schoolId);
  }
  const sql = `select * from postings ${where.length ? 'where ' + where.join(' and ') : ''}
    order by coalesce(posted_at, apply_start, apply_end) desc`;
  return (await q(sql, args)).rows.map((r) => toPosting(r as Row));
}
/** Postings from the personal boards one person connected. */
export async function listOwnPostings(owner: string, schoolId: string | null): Promise<Posting[]> {
  return (await q(
    `select p.* from postings p join source_owners o on o.source_id = p.source_id join sources s on s.id = p.source_id
     where o.owner = ? and s.shared = 0 and (p.school_id is null or p.school_id = ?)`,
    [owner, schoolId],
  )).rows.map((r) => toPosting(r as Row));
}
/** Notices an admin typed in, newest first. */
export async function listManual(limit: number): Promise<Posting[]> {
  return (await q(`select * from postings where manual = 1 order by ${WHEN} desc limit ?`, [limit])).rows.map((r) => toPosting(r as Row));
}
export async function deletePosting(id: number) {
  await q('delete from postings where id = ? and manual = 1', [id]);
}

/** Hosts whose owners asked not to be collected (or that an admin excluded). */
export async function listBlockedHosts(): Promise<{ host: string; reason: string; createdAt: string }[]> {
  return (await q('select * from blocked_hosts order by created_at desc')).rows
    .map((r) => ({ host: String(r.host), reason: String(r.reason), createdAt: String(r.created_at) }));
}
const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');
const under = (host: string, root: string) => host === root || host.endsWith('.' + root);
export async function isHostBlocked(host: string) {
  const h = bare(host);
  return (await listBlockedHosts()).find((b) => under(h, b.host)) ?? null;
}
/** Blocks a host: its sources are removed and everything collected from it is deleted. */
export async function blockHost(host: string, reason: string) {
  const h = bare(host);
  const match = (u: unknown) => {
    try {
      return under(bare(new URL(String(u)).hostname), h);
    } catch {
      return false;
    }
  };
  const posts = (await q('select id, url from postings')).rows.filter((r) => match(r.url)).map((r) => Number(r.id));
  const srcs = (await q('select id, url from sources')).rows.filter((r) => match(r.url)).map((r) => Number(r.id));
  await (await db()).batch(
    [
      { sql: 'insert into blocked_hosts (host, reason) values (?, ?) on conflict (host) do update set reason = excluded.reason', args: [h, reason] },
      ...posts.map((id) => ({ sql: 'delete from postings where id = ?', args: [id] })),
      ...srcs.map((id) => ({ sql: 'delete from source_owners where source_id = ?', args: [id] })),
      ...srcs.map((id) => ({ sql: 'delete from sources where id = ?', args: [id] })),
    ],
    'write',
  );
  return posts.length;
}
export async function unblockHost(host: string) {
  await q('delete from blocked_hosts where host = ?', [host]);
}

/** Owner '*' is everyone: the admin's choices. */
export const EVERYONE = '*';
export type Marks = Map<string, 'hide' | 'show'>;
export async function marksFor(owner: string): Promise<Marks> {
  const rows = (await q('select series_key, mark from posting_marks where owner = ?', [owner])).rows;
  return new Map(rows.map((r) => [String(r.series_key), r.mark as 'hide' | 'show']));
}
export async function setMark(owner: string, seriesKey: string, mark: 'hide' | 'show' | null) {
  if (mark) await q(`insert into posting_marks (owner, series_key, mark) values (?, ?, ?)
    on conflict (owner, series_key) do update set mark = excluded.mark`, [owner, seriesKey, mark]);
  else await q('delete from posting_marks where owner = ? and series_key = ?', [owner, seriesKey]);
}
export async function mutedWords(owner: string): Promise<string[]> {
  return (await q('select word from muted_words where owner = ? order by created_at', [owner])).rows.map((r) => String(r.word));
}
export async function muteWord(owner: string, word: string) {
  await q('insert or ignore into muted_words (owner, word) values (?, ?)', [owner, word]);
}
export async function unmuteWord(owner: string, word: string) {
  await q('delete from muted_words where owner = ? and word = ?', [owner, word]);
}

/** Where a person is with a notice they saved. */
export const SAVED_STATUS = {
  interested: '관심 있음',
  planned: '지원 예정',
  preparing: '준비 중',
  applied: '지원 완료',
  waiting: '결과 대기',
  passed: '합격',
  failed: '불합격',
  paused: '보류',
} as const;
export type SavedStatus = keyof typeof SAVED_STATUS;
export const isSavedStatus = (v: unknown): v is SavedStatus => typeof v === 'string' && v in SAVED_STATUS;
export type Saved = {
  seriesKey: string; schoolId: string | null; title: string; url: string;
  status: SavedStatus; memo: string; due: string | null; createdAt: string; updatedAt: string;
};
export async function savedFor(owner: string): Promise<Saved[]> {
  return (await q('select * from saved where owner = ? order by created_at desc', [owner])).rows.map((r) => ({
    seriesKey: String(r.series_key), schoolId: r.school_id ? String(r.school_id) : null, title: String(r.title), url: String(r.url),
    status: (isSavedStatus(r.status) ? r.status : 'interested') as SavedStatus, memo: String(r.memo ?? ''), due: r.due ? String(r.due) : null,
    createdAt: String(r.created_at), updatedAt: String(r.updated_at),
  }));
}
export async function countSaved(owner: string) {
  return Number((await q('select count(*) n from saved where owner = ?', [owner])).rows[0].n);
}
export async function save(owner: string, item: { seriesKey: string; schoolId: string | null; title: string; url: string }) {
  await q(`insert into saved (owner, series_key, school_id, title, url) values (?, ?, ?, ?, ?)
    on conflict (owner, series_key, school_id) do update set title = excluded.title, url = excluded.url, updated_at = datetime('now')`,
  [owner, item.seriesKey, item.schoolId ?? '', item.title, item.url]);
}
export async function unsave(owner: string, seriesKey: string, schoolId: string | null) {
  await q('delete from saved where owner = ? and series_key = ? and school_id = ?', [owner, seriesKey, schoolId ?? '']);
}
export async function updateSaved(owner: string, seriesKey: string, schoolId: string | null, v: { status: SavedStatus; memo: string; due: string | null }) {
  await q(`update saved set status = ?, memo = ?, due = ?, updated_at = datetime('now') where owner = ? and series_key = ? and school_id = ?`,
    [v.status, v.memo, v.due, owner, seriesKey, schoolId ?? '']);
}
export async function interestsFor(owner: string): Promise<string[]> {
  return (await q('select word from interests where owner = ? order by created_at', [owner])).rows.map((r) => String(r.word));
}
export async function addInterest(owner: string, word: string) {
  await q('insert or ignore into interests (owner, word) values (?, ?)', [owner, word]);
}
export async function removeInterest(owner: string, word: string) {
  await q('delete from interests where owner = ? and word = ?', [owner, word]);
}
