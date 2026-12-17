// Fetches each enabled source politely (one request at a time, a pause
// between pages) and stores what it finds.
import { listSources, recordRun, upsertPostings, type NewPosting, type Source } from './db.ts';
import { parseBoard, parseRss, parseWevity, type Item } from './parse.ts';
import { classify, isFollowUp, seriesKey, todayKst } from './text.ts';

const UA = 'CampusRadar/0.2 (+https://github.com/mmnn0430/campus-radar)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchText(url: string, timeoutMs = 12_000): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml,*/*' },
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

export async function collectSource(source: Source, fetcher = fetchText) {
  const today = todayKst();
  const items: Item[] = [];
  try {
    for (let page = 1; page <= Math.max(1, source.pages); page++) {
      const url = pageUrl(source, page);
      if (!url) break;
      if (page > 1) await sleep(1500);
      const got = parseFor(source, await fetcher(url), url, today);
      if (!got.length) {
        if (page === 1) throw new Error('목록을 찾지 못했습니다 (게시판 형식을 확인해 주세요)');
        break;
      }
      items.push(...got);
    }
    const added = upsertPostings(toPostings(source, items));
    const status = `성공: ${items.length}건 확인, 새 글 ${added}건`;
    recordRun(source.id, status, items.length);
    return { ok: true as const, found: items.length, added, status };
  } catch (e) {
    const status = `실패: ${(e as Error).message}`;
    recordRun(source.id, status, null);
    return { ok: false as const, found: 0, added: 0, status };
  }
}

export async function collectAll() {
  const results = [];
  for (const s of listSources().filter((s) => s.enabled)) {
    results.push({ source: s.name, ...(await collectSource(s)) });
  }
  return results;
}
