// Fetches each enabled source politely (one request at a time, a pause
// between pages) and stores what it finds.
import { isHostBlocked, listSources, recordHistory, recordRun, upsertPostings, type NewPosting, type Source } from './db.ts';
import { automationBlocked, checkRobots, MIN_RUN_GAP_MS, REQUEST_GAP_MS, USER_AGENT } from './policy.ts';
import { parseBoard, parseRss, parseWevity, type Item } from './parse.ts';
import { addDays, classify, isFollowUp, seriesKey, todayKst } from './text.ts';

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
    seriesKey: seriesKey(it.title),
    postedAt: it.postedAt,
    applyStart: it.applyStart ?? null,
    applyEnd: it.applyEnd ?? null,
    organizer: it.organizer ?? null,
    followUp: isFollowUp(it.title),
    manual: false,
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

/**
 * Reads the first few pages, then, until the board's past has been read once,
 * continues deeper from where the last run stopped. Past pages are read once,
 * not every day.
 */
export async function collectSource(source: Source, fetcher = fetchText, deadline = Date.now() + 40_000) {
  const today = todayKst();
  const cutoff = addDays(today, -365 * HISTORY_YEARS);
  const items: Item[] = [];
  let read = 0;
  const readPage = async (page: number) => {
    const url = pageUrl(source, page);
    if (!url) return null;
    if (read > 0) await sleep(REQUEST_GAP_MS);
    read++;
    return parseFor(source, await fetcher(url), url, today);
  };
  const room = () => read < PAGES_PER_CALL && Date.now() + REQUEST_GAP_MS + 3000 < deadline;
  try {
    const no = await refusal(source, fetcher);
    if (no) throw new Error(no);
    const recent = Math.min(Math.max(1, source.pages), RECENT_PAGES);
    for (let page = 1; page <= recent; page++) {
      if (page > 1 && !room()) break;
      const got = await readPage(page);
      if (!got?.length) {
        if (page === 1) throw new Error('목록을 찾지 못했습니다 (게시판 형식을 확인해 주세요)');
        break;
      }
      items.push(...got);
    }
    let history = '';
    if (!source.historyDone) {
      let page = Math.max(source.backfillPage ?? recent + 1, recent + 1);
      let done = page > source.pages || !pageUrl(source, page);
      while (!done && room()) {
        const got = await readPage(page);
        const dates = (got ?? []).map((it) => it.postedAt ?? it.applyEnd).filter(Boolean) as string[];
        if (got?.length) items.push(...got);
        page++;
        done = !got?.length || page > source.pages || (dates.length > 0 && dates.every((d) => d < cutoff));
      }
      await recordHistory(source.id, done ? null : page, done);
      history = done ? ', 지난 기록 다 읽음' : `, 지난 기록 ${page - 1}쪽까지 읽음`;
    }
    const added = await upsertPostings(toPostings(source, items));
    const status = `성공: ${items.length}건 확인, 새 글 ${added}건${history}`;
    await recordRun(source.id, status, items.length);
    return { ok: true as const, found: items.length, added, status };
  } catch (e) {
    const status = `실패: ${(e as Error).message}`;
    await recordRun(source.id, status, null);
    return { ok: false as const, found: 0, added: 0, status };
  }
}

/**
 * Collects every enabled source, oldest-checked first, within a time budget
 * (serverless functions have a time limit; what is left waits for the next run).
 * Scheduled runs skip sources checked in the last 6 hours, unless their
 * past pages are still being read.
 */
export async function collectAll({ scheduled = false, budgetMs = Infinity } = {}) {
  const deadline = Date.now() + budgetMs;
  const results = [];
  const sources = (await listSources())
    .filter((s) => s.enabled)
    .sort((a, b) => (a.lastRunAt ?? '').localeCompare(b.lastRunAt ?? ''));
  for (const s of sources) {
    // Boards still filling in their past keep going on every run; the rest wait 6 hours.
    if (scheduled && s.historyDone && s.lastRunAt && Date.now() - Date.parse(s.lastRunAt) < MIN_RUN_GAP_MS) continue;
    if (Date.now() > deadline - 5000) break;
    results.push({ source: s.name, ...(await collectSource(s, fetchText, Math.min(deadline, Date.now() + 40_000))) });
  }
  return results;
}
