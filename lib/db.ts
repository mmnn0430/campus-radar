// Storage on libSQL: a local SQLite file by default, or a Turso database when
// TURSO_DATABASE_URL is set (needed on hosts that wipe their disk, like Vercel).
import { createClient, type Client, type InStatement } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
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
create table if not exists blocked_hosts (
  host text primary key,
  reason text not null,
  created_at text not null default (datetime('now'))
);
-- Serverless instances can race on first start; keep one row per board.
delete from sources where id not in (select min(id) from sources group by url, ifnull(school_id, ''));
create unique index if not exists sources_url_school on sources(url, ifnull(school_id, ''));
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
/** The database, with tables created on first use. */
export async function db(): Promise<Client> {
  client ??= makeClient();
  ready ??= client.executeMultiple(SCHEMA);
  await ready;
  return client;
}
/** For tests: start over with a fresh in-memory database. */
export async function resetDb() {
  client?.close();
  client = makeClient('file::memory:');
  ready = client.executeMultiple(SCHEMA);
  await ready;
}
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
});

export async function listSources(): Promise<Source[]> {
  return (await q('select * from sources order by school_id is not null, school_id, id')).rows.map((r) => toSource(r as Row));
}
export async function getSource(id: number) {
  const r = (await q('select * from sources where id = ?', [id])).rows[0];
  return r ? toSource(r as Row) : null;
}
export async function addSource(s: Omit<Source, 'id' | 'lastRunAt' | 'lastStatus' | 'lastCount' | 'enabled'>) {
  await q(
    `insert or ignore into sources (name, kind, url, category, school_id, page_param, pages) values (?, ?, ?, ?, ?, ?, ?)`,
    [s.name, s.kind, s.url, s.category, s.schoolId, s.pageParam, s.pages],
  );
  return Number((await q('select id from sources where url = ? and school_id is ?', [s.url, s.schoolId])).rows[0].id);
}
export async function removeSource(id: number) {
  await q('delete from sources where id = ?', [id]);
}
export async function setSourceEnabled(id: number, enabled: boolean) {
  await q('update sources set enabled = ? where id = ?', [enabled ? 1 : 0, id]);
}
export async function recordRun(id: number, status: string, count: number | null) {
  await q('update sources set last_run_at = ?, last_status = ?, last_count = ? where id = ?', [new Date().toISOString(), status, count, id]);
}

export type NewPosting = Omit<Posting, 'id'>;
/** Inserts or refreshes postings in one batch; returns how many were new. */
export async function upsertPostings(items: NewPosting[]) {
  if (!items.length) return 0;
  const sourceIds = [...new Set(items.map((p) => p.sourceId))];
  const known = new Map<string, number>();
  for (const sid of sourceIds)
    for (const r of (await q('select id, url, title from postings where source_id is ?', [sid])).rows)
      known.set(`${sid}\u001f${r.url}\u001f${r.title}`, Number(r.id));
  const stmts: InStatement[] = [];
  let added = 0;
  for (const p of items) {
    const key = `${p.sourceId}\u001f${p.url}\u001f${p.title}`;
    const id = known.get(key);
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
export async function listPostings(filter: { schoolId?: string | null; seriesKey?: string } = {}): Promise<Posting[]> {
  const where: string[] = [];
  const args: (string | null)[] = [];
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
      ...srcs.map((id) => ({ sql: 'delete from sources where id = ?', args: [id] })),
    ],
    'write',
  );
  return posts.length;
}
export async function unblockHost(host: string) {
  await q('delete from blocked_hosts where host = ?', [host]);
}
