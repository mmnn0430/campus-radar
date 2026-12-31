// Fetches each enabled source politely (one request at a time, a pause
// between pages) and stores what it finds.
import {
  isHostBlocked, listSources, recordHistory, recordPeriod, recordRun, recordStatus, upsertPostings, withoutPeriod, type NewPosting, type Posting, type Source,
} from './db.ts';
import { keyFor, majorByKey } from './majors.ts';
import { isInstitutionContest } from './orgs.ts';
import { automationBlocked, checkRobots, MIN_RUN_GAP_MS, REQUEST_GAP_MS, USER_AGENT } from './policy.ts';
import { parseBoard, parseRss, parseWevity, parseWevityPeriod, wevityRemoved, type Item, type Period } from './parse.ts';
import { priorityOf } from './setup.ts';
import { forecastable } from './stage.ts';
import { addDays, classify, isFollowUp, todayKst } from './text.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchText(url: string, timeoutMs = 12_000): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,application/xml,*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > 8_000_000) throw new Error('응답이 너무 큽니다');
  // Many Korean school sites still serve EUC-KR.
  const head = new TextDecoder('latin1').decode(buf.slice(0, 2048));
  const charset =
    res.headers.get('content-type')?.match(/charset=([\w-]+)/i)?.[1] ||
    head.match(/charset=["']?([\w-]+)/i)?.[1] ||
    head.match(/encoding=["']([\w-]+)/i)?.[1] ||
    'utf-8';
  try {
    return new TextDecoder(charset.toLowerCase()).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

export function pageUrl(source: Pick<Source, 'url' | 'kind' | 'pageParam'>, page: number) {
  const u = new URL(source.url);
  const param = source.kind === 'wevity' ? 'gp' : source.pageParam;
  if (page > 1 && param) u.searchParams.set(param, String(page));
  else if (page > 1) return null;
  return u.toString();
}

export function parseFor(source: Pick<Source, 'kind'>, body: string, url: string, today: string): Item[] {
  if (source.kind === 'rss') return parseRss(body);
  if (source.kind === 'wevity') return parseWevity(body, today);
  return parseBoard(body, url, today);
}

export function toPostings(source: Source, items: Item[]): NewPosting[] {
  return items.map((it) => ({
    sourceId: source.id,
    sourceName: source.name,
    schoolId: source.schoolId,
    title: it.title,
    url: it.url,
    // Wevity's section is contests; activities that slip in are reclassified.
    category: classify(it.title, source.category),
    seriesKey: keyFor(it.title, source.schoolId),
    postedAt: it.postedAt,
    applyStart: it.applyStart ?? null,
    applyEnd: it.applyEnd ?? null,
    organizer: it.organizer ?? null,
    followUp: isFollowUp(it.title),
    manual: false,
    upcoming: it.upcoming ?? false,
  }));
}

/** Why a source must not be fetched right now, or null when it may be. */
export async function refusal(source: Source, fetcher: (u: string) => Promise<string>) {
  const host = new URL(source.url).hostname;
  const tos = automationBlocked(host);
  if (tos) return `${tos.name}: ${tos.reason}`;
  const excluded = await isHostBlocked(host);
  if (excluded) return `수집 제외 사이트: ${excluded.reason}`;
  const robots = await checkRobots(source.url, fetcher);
  return robots.ok ? null : robots.reason!;
}

/** Pages every run reads to catch new notices. */
export const RECENT_PAGES = 3;
/** Past notices older than this are not needed for a forecast. */
export const HISTORY_YEARS = 4;
/** Most pages one call reads, so a run fits in a serverless time limit. */
export const PAGES_PER_CALL = 25;

/** A list of calls still open. It has no past to read back; every run reads all of it. */
const isOpenList = (s: Pick<Source, 'kind' | 'url'>) => s.kind === 'wevity' && !/[?&]mode=end\b/.test(s.url);

/** Waits so that requests to one host stay apart, also from one source to the next. */
const lastAsked = new Map<string, number>();
async function pace(url: string) {
  const host = new URL(url).hostname;
  const wait = (lastAsked.get(host) ?? 0) + REQUEST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastAsked.set(host, Date.now());
}
const hasRoom = (deadline: number) => Date.now() + REQUEST_GAP_MS + 3000 < deadline;

type Result = { ok: boolean; found: number; added: number; status: string };

/**
 * Reads the first few pages (`recent`), then, until the board's past has been
 * read once, continues deeper from where the last run stopped (`history`).
 * Past pages are read once, not every day.
 */
export async function collectSource(
  source: Source, fetcher = fetchText, deadline = Date.now() + 40_000, { recent = true, history = true } = {},
): Promise<Result> {
  const today = todayKst();
  const cutoff = addDays(today, -365 * HISTORY_YEARS);
  const items: Item[] = [];
  let read = 0;
  const readPage = async (page: number) => {
    const url = pageUrl(source, page);
    if (!url) return null;
    await pace(url);
    read++;
    return parseFor(source, await fetcher(url), url, today);
  };
  const room = () => read < PAGES_PER_CALL && hasRoom(deadline);
  const openList = isOpenList(source);
  const top = Math.max(1, openList ? source.pages : Math.min(source.pages, RECENT_PAGES));
  let past = '';
  try {
    const no = await refusal(source, fetcher);
    if (no) throw new Error(no);
    for (let page = 1; recent && page <= top; page++) {
      if (page > 1 && !room()) break;
      const got = await readPage(page);
      if (!got?.length) {
        if (page === 1) throw new Error('목록을 찾지 못했습니다 (게시판 형식을 확인해 주세요)');
        break;
      }
      items.push(...got);
      // An open list goes on into closed calls; those are the closed list's job.
      if (openList && got.every((it) => it.applyEnd && it.applyEnd < today)) break;
    }
    if (openList) {
      if (!source.historyDone) await recordHistory(source.id, null, true);
    } else if (history && !source.historyDone) {
      let page = Math.max(source.backfillPage ?? top + 1, top + 1);
      let done = page > source.pages || !pageUrl(source, page);
      let empty = 0;
      let oldest = '';
      while (!done && room()) {
        const got = await readPage(page);
        const dates = (got ?? []).map((it) => it.postedAt ?? it.applyEnd).filter(Boolean) as string[];
        if (got?.length) items.push(...got);
        for (const d of dates) if (!oldest || d < oldest) oldest = d;
        page++;
        empty = got?.length ? 0 : empty + 1;
        // One blank page can be a hiccup on a list hundreds of pages long.
        const ended = empty >= (source.kind === 'wevity' ? 2 : 1);
        done = ended || page > source.pages || (dates.length > 0 && dates.every((d) => d < cutoff));
      }
      await recordHistory(source.id, done ? null : page - empty, done);
      const back = oldest ? ` (${oldest.slice(0, 7).replace('-', '.')}까지)` : '';
      past = done ? `지난 기록 다 읽음${back}` : `지난 기록 ${page - 1}쪽까지 읽음${back}`;
    }
    const added = await upsertPostings(toPostings(source, items));
    const status = `성공: ${items.length}건 확인, 새 글 ${added}건${past && ', ' + past}`;
    if (recent) await recordRun(source.id, status, items.length);
    else await recordStatus(source.id, status);
    return { ok: true, found: items.length, added, status };
  } catch (e) {
    const status = `실패: ${(e as Error).message}`;
    if (recent) await recordRun(source.id, status, null);
    else await recordStatus(source.id, status);
    return { ok: false, found: 0, added: 0, status };
  }
}

/** Most notices one step opens for their application period. */
const PERIODS_PER_STEP = 12;

/**
 * Opens notices one by one for the application period the lists leave out:
 * lists only say how many days are left, so without it a forecast can only
 * name the closing day. `open` and `repeating` are institution contests that
 * are open now or come back every year; `others` is everyone else's that come
 * back every year. Only the dates are kept, and for institution contests the
 * prize and the contest's own address.
 */
export async function collectPeriods(which: 'open' | 'repeating' | 'others', fetcher = fetchText, deadline = Date.now() + 40_000): Promise<Result | null> {
  const institution = (p: Posting) => !!majorByKey(p.seriesKey) || isInstitutionContest(p);
  const wanted = (await withoutPeriod(which === 'open' ? 'open' : 'repeating', todayKst()))
    .filter((p) => !p.followUp && (which === 'others' ? !institution(p) && forecastable(p.title, false) : institution(p)))
    .slice(0, PERIODS_PER_STEP);
  if (!wanted.length || !hasRoom(deadline)) return null;
  let found = 0;
  let read = 0;
  let odd = 0;
  try {
    const host = new URL(wanted[0].url).hostname;
    const excluded = automationBlocked(host) ?? (await isHostBlocked(host));
    if (excluded) return null;
    for (const p of wanted) {
      if (!hasRoom(deadline)) break;
      const robots = await checkRobots(p.url, fetcher);
      if (!robots.ok) throw new Error(robots.reason);
      await pace(p.url);
      let v: Period | null = null;
      let gone = false;
      try {
        const body = await fetcher(p.url);
        v = parseWevityPeriod(body);
        gone = !v && wevityRemoved(body);
      } catch (e) {
        gone = /HTTP 4(?:04|10)/.test((e as Error).message);
        if (!gone) throw e;
      }
      if (!v && !gone) {
        // Not the page we know. Leave it for later, and stop if it is not just this one.
        if (++odd >= 3) throw new Error('공고 형식을 알아볼 수 없습니다');
        continue;
      }
      const about = which !== 'others' && v ? { homeUrl: v.homeUrl, prize: v.prize } : { homeUrl: null, prize: null };
      await recordPeriod(p.id, { applyStart: v?.applyStart ?? null, applyEnd: v?.applyEnd ?? null, ...about });
      read++;
      if (v?.applyStart) found++;
    }
    return { ok: true, found: read, added: 0, status: `성공: ${read}건 중 ${found}건의 접수 기간 확인` };
  } catch (e) {
    return { ok: false, found: read, added: 0, status: `실패: ${(e as Error).message}` };
  }
}

/**
 * One round of collecting within a time budget (serverless functions have a
 * time limit; what is left waits for the next call):
 *  1. new notices of every source not checked in the last hours, institution lists first;
 *  2. application periods of institution contests that are open now;
 *  3. past pages: short boards, then institution lists;
 *  4. application periods of institution contests that come back every year;
 *  5. past pages of everything else;
 *  6. application periods of all other contests that come back every year. Last,
 *     as there are thousands, and only a read past tells which ones come back.
 */
export async function collectAll({ scheduled = false, budgetMs = Infinity, fetcher = fetchText } = {}) {
  const deadline = Date.now() + budgetMs;
  const slice = () => Math.min(deadline, Date.now() + 40_000);
  const results: (Result & { source: string })[] = [];
  const sources = (await listSources()).filter((s) => s.enabled);
  const gap = scheduled ? MIN_RUN_GAP_MS : 10 * 60_000;
  const due = sources
    .filter((s) => !s.lastRunAt || Date.now() - Date.parse(s.lastRunAt) >= gap)
    .sort((a, b) => priorityOf(b.url) - priorityOf(a.url) || (a.lastRunAt ?? '').localeCompare(b.lastRunAt ?? ''));
  for (const s of due) {
    if (!hasRoom(deadline)) return results;
    results.push({ source: s.name, ...(await collectSource(s, fetcher, slice(), { history: false })) });
  }
  const PERIODS = { open: '접수 중 대회 접수 기간', repeating: '해마다 여는 대회 접수 기간', others: '해마다 여는 일반 대회 접수 기간' };
  const periods = async (which: keyof typeof PERIODS) => {
    const r = await collectPeriods(which, fetcher, slice());
    if (r) results.push({ source: PERIODS[which], ...r });
    return !!r?.ok && r.found > 0; // nothing read: what is left cannot be read now
  };
  const history = async (list: Source[]) => {
    for (const s of list) {
      if (!hasRoom(deadline)) return;
      results.push({ source: s.name, ...(await collectSource(s, fetcher, slice(), { recent: false })) });
    }
  };
  // Read the list again: a source checked just now may have changed.
  const behind = (await listSources()).filter((s) => s.enabled && !s.historyDone && !isOpenList(s));
  const short = (s: Source) => s.pages <= 40;
  await periods('open');
  await history(behind.filter((s) => short(s) || priorityOf(s.url) > 0).sort((a, b) => Number(short(b)) - Number(short(a))));
  await periods('repeating');
  await history(behind.filter((s) => !short(s) && priorityOf(s.url) === 0));
  while (await periods('others'));
  return results;
}
