// SQLite storage (Node's built-in node:sqlite). One file, data/campus-radar.db
// by default; set DATABASE_PATH to move it.
import { DatabaseSync } from 'node:sqlite';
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
create index if not exists postings_series on postings(series_key);
create index if not exists postings_school on postings(school_id);
`;

let db: DatabaseSync | null = null;
export function getDb(path = process.env.DATABASE_PATH || 'data/campus-radar.db') {
  if (db) return db;
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  db = new DatabaseSync(path);
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
  db.exec(SCHEMA);
  return db;
}
/** For tests: start over with a fresh in-memory database. */
export function resetDb() {
  db?.close();
  db = null;
  return getDb(':memory:');
}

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

export function listSources(): Source[] {
  return getDb().prepare('select * from sources order by school_id is not null, school_id, id').all().map(toSource);
}
export function getSource(id: number) {
  const r = getDb().prepare('select * from sources where id = ?').get(id);
  return r ? toSource(r) : null;
}
export function addSource(s: Omit<Source, 'id' | 'lastRunAt' | 'lastStatus' | 'lastCount' | 'enabled'>) {
  const r = getDb()
    .prepare(
      `insert into sources (name, kind, url, category, school_id, page_param, pages)
       values (?, ?, ?, ?, ?, ?, ?)
       on conflict (url, school_id) do update set name = excluded.name
       returning id`,
    )
    .get(s.name, s.kind, s.url, s.category, s.schoolId, s.pageParam, s.pages) as Row;
  return Number(r.id);
}
export function removeSource(id: number) {
  getDb().prepare('delete from sources where id = ?').run(id);
}
export function setSourceEnabled(id: number, enabled: boolean) {
  getDb().prepare('update sources set enabled = ? where id = ?').run(enabled ? 1 : 0, id);
}
export function recordRun(id: number, status: string, count: number | null) {
  getDb()
    .prepare('update sources set last_run_at = ?, last_status = ?, last_count = ? where id = ?')
    .run(new Date().toISOString(), status, count, id);
}

export type NewPosting = Omit<Posting, 'id'>;
/** Inserts or refreshes postings; returns how many were new. */
export function upsertPostings(items: NewPosting[]) {
  const d = getDb();
  const find = d.prepare(
    'select id from postings where source_id is ? and url = ? and title = ?',
  );
  const ins = d.prepare(
    `insert into postings (source_id, source_name, school_id, title, url, category, series_key,
       posted_at, apply_start, apply_end, organizer, follow_up, manual)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const upd = d.prepare(
    `update postings set category = ?, series_key = ?,
       posted_at = coalesce(?, posted_at), apply_start = coalesce(?, apply_start),
       apply_end = coalesce(?, apply_end), organizer = coalesce(?, organizer), follow_up = ?
     where id = ?`,
  );
  let added = 0;
  d.exec('begin');
  try {
    for (const p of items) {
      const hit = find.get(p.sourceId, p.url, p.title) as Row | undefined;
      if (hit) {
        upd.run(p.category, p.seriesKey, p.postedAt, p.applyStart, p.applyEnd, p.organizer, p.followUp ? 1 : 0, Number(hit.id));
      } else {
        ins.run(p.sourceId, p.sourceName, p.schoolId, p.title, p.url, p.category, p.seriesKey,
          p.postedAt, p.applyStart, p.applyEnd, p.organizer, p.followUp ? 1 : 0, p.manual ? 1 : 0);
        added++;
      }
    }
    d.exec('commit');
  } catch (e) {
    d.exec('rollback');
    throw e;
  }
  return added;
}
export function listPostings(filter: { schoolId?: string | null; seriesKey?: string } = {}): Posting[] {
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
  return getDb().prepare(sql).all(...args).map(toPosting);
}
export function deletePosting(id: number) {
  getDb().prepare('delete from postings where id = ? and manual = 1').run(id);
}

/** Hosts whose owners asked not to be collected (or that an admin excluded). */
export function listBlockedHosts(): { host: string; reason: string; createdAt: string }[] {
  return getDb().prepare('select * from blocked_hosts order by created_at desc').all()
    .map((r) => ({ host: String(r.host), reason: String(r.reason), createdAt: String(r.created_at) }));
}
export function isHostBlocked(host: string) {
  const h = host.toLowerCase().replace(/^www\./, '');
  return listBlockedHosts().find((b) => h === b.host || h.endsWith('.' + b.host)) ?? null;
}
/** Blocks a host: its sources are removed and everything collected from it is deleted. */
export function blockHost(host: string, reason: string) {
  const h = host.toLowerCase().replace(/^www\./, '');
  const d = getDb();
  d.prepare('insert into blocked_hosts (host, reason) values (?, ?) on conflict (host) do update set reason = excluded.reason').run(h, reason);
  const match = (u: string) => {
    try {
      const x = new URL(u).hostname.toLowerCase().replace(/^www\./, '');
      return x === h || x.endsWith('.' + h);
    } catch {
      return false;
    }
  };
  let removed = 0;
  d.exec('begin');
  for (const r of d.prepare('select id, url from postings').all()) if (match(String(r.url))) { d.prepare('delete from postings where id = ?').run(Number(r.id)); removed++; }
  for (const r of d.prepare('select id, url from sources').all()) if (match(String(r.url))) d.prepare('delete from sources where id = ?').run(Number(r.id));
  d.exec('commit');
  return removed;
}
export function unblockHost(host: string) {
  getDb().prepare('delete from blocked_hosts where host = ?').run(host);
}
