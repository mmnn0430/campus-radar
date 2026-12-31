// One notice, one row. A board that edits a notice's title (Wevity adds
// "(내용수정)", schools fix typos) used to leave the old title behind as a
// second notice. Notices are matched by the post they link to.
import type { Posting } from './db.ts';

/** Query parameters that name the post itself on boards whose links differ only in list context. */
const POST_PARAMS: Record<string, string[]> = { 'wevity.com': ['ix'] };

/**
 * Parameters that only say where the list was when the link was read (page,
 * search box). Boards repeat them in each post's link, so the same post read
 * from page 1 today and page 2 next week would otherwise look like two posts.
 */
const LIST_CONTEXT = /^(?:page|pageindex|pageno|perpage|cpage|startpage|listno|searchtxt|searchdiv|searchtype|searchtext|searchword|searchkey|btin\.page|btin\.search_type|btin\.search_text|btin\.note_div|popupdeco)$/i;

/** Whether a link names its post exactly, so every row with the same link is that post. */
export function isNamedPost(url: string): boolean {
  try {
    const u = new URL(url);
    const named = POST_PARAMS[u.hostname.replace(/^www\./, '')];
    return !!named && named.every((k) => u.searchParams.get(k));
  } catch {
    return false;
  }
}

/** A key for the post a link points at, or null when the link cannot identify one. */
export function postKey(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, '');
  const named = POST_PARAMS[host];
  if (named) {
    const v = named.map((k) => u.searchParams.get(k)).filter(Boolean);
    return v.length ? `${host}#${v.join('/')}` : null;
  }
  const params = [...u.searchParams].filter(([k]) => !LIST_CONTEXT.test(k)).sort(([a], [b]) => a.localeCompare(b));
  return `${host}${u.pathname}?${params.map(([k, v]) => `${k}=${v}`).join('&')}`;
}

/**
 * Boards that link every row to the list page give many notices one link,
 * so a link shared by more than this many rows is not treated as one post.
 */
const MAX_VERSIONS = 4;

/** Keeps the newest row of each post and carries over dates the newer one lacks. */
export function dedupePostings(items: Posting[]): Posting[] {
  const groups = new Map<string, Posting[]>();
  for (const p of items) {
    const k = postKey(p.url);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const drop = new Set<number>();
  const merged = new Map<number, Posting>();
  for (const g of groups.values()) {
    if (g.length < 2 || (g.length > MAX_VERSIONS && !isNamedPost(g[0].url))) continue;
    const sorted = [...g].sort((a, b) => b.id - a.id);
    const keep = { ...sorted[0] };
    for (const old of sorted.slice(1)) {
      keep.postedAt ??= old.postedAt;
      keep.applyStart ??= old.applyStart;
      keep.applyEnd ??= old.applyEnd;
      keep.organizer ??= old.organizer;
      keep.homeUrl ??= old.homeUrl;
      keep.prize ??= old.prize;
      drop.add(old.id);
    }
    merged.set(keep.id, keep);
  }
  return items.filter((p) => !drop.has(p.id)).map((p) => merged.get(p.id) ?? p);
}
