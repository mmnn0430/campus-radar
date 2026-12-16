import { analyze, normalizeUrl, todayKST, type Notice } from './campus';
import { collect, type Source } from './boards';
import { KINDS, type Kind } from './classify';
import { applyStatus, boardContest, type Contest } from './contests';
import { analyzeContests } from './contest-forecast';
import { summarizeBacktest } from './forecast';
import {
  collectWevity,
  loadContests,
  shouldCollect,
  sourceReport,
  upsertContest,
  type DB,
  type RunSummary,
} from './contest-store';

export const noticeKey = (n: { url: string | null; title: string; date: string }) =>
  n.url ? normalizeUrl(n.url) : `${n.title}|${n.date}`;

export async function applyOverrides(db: DB, notices: Notice[]) {
  const rows = (
    await db
      .prepare('SELECT notice_key, kind FROM classification_overrides')
      .all<{ notice_key: string; kind: string }>()
  ).results;
  const map = new Map(rows.map((r) => [r.notice_key, r.kind as Kind]));
  for (const n of notices) {
    const kind = map.get(noticeKey(n));
    if (kind && KINDS.includes(kind)) {
      n.kind = kind;
      n.reason = '관리자 수정';
      n.overridden = true;
    }
  }
  return map.size;
}

// Current external contests appear in 실제 공지 next to board notices.
function externalNotice(c: Contest & { firstSeen?: string }, today: string): Notice & Record<string, unknown> {
  return {
    title: c.rawTitle,
    display: c.title,
    content: '',
    date: c.postedAt || c.firstSeen?.slice(0, 10) || today,
    source: c.sourceName,
    url: c.url,
    kind: c.kind,
    reason: c.reason,
    external: true,
    organizer: c.organizer,
    eligibility: c.eligibility,
    restriction: c.restriction,
    applyStart: c.applyStart,
    applyEnd: c.applyEnd,
    applyUrl: c.applyUrl,
    applyStatus: applyStatus(c, today),
    official: c.official,
  };
}

export async function buildPayload(
  db: DB | null,
  sources: Source[],
  opts: { force?: boolean; collectExternal?: boolean } = {},
) {
  const today = todayKST();
  let contestsError: string | null = null;
  let wevityRun: RunSummary | null = null;
  const external = async () => {
    if (!db || opts.collectExternal === false) return;
    try {
      if (opts.force || (await shouldCollect(db)))
        wevityRun = await collectWevity(db, undefined, { pause: 250, maxRequests: 14 });
    } catch (e) {
      contestsError = String(e);
    }
  };
  const [result] = await Promise.all([collect(sources), external()]);
  let overrides = 0;
  if (db)
    try {
      overrides = await applyOverrides(db, result.notices);
    } catch {
      /* Overrides table missing before migration: classification still works. */
    }
  const board = analyze(result.notices);
  const fromBoards = result.notices
    .map((n) => boardContest(n))
    .filter((c): c is Contest => !!c);
  let stored: (Contest & { firstSeen: string })[] = [];
  if (db)
    try {
      // Board contests are stored too, so calendars and alerts can be built
      // without re-reading every board.
      const now = new Date().toISOString();
      for (const c of fromBoards) await upsertContest(db, c, now, { detail: true });
      stored = await loadContests(db);
    } catch (e) {
      contestsError = contestsError || '공모전 저장소를 읽지 못했습니다: ' + String(e);
    }
  const contests = analyzeContests(
    db && !contestsError ? stored : [...stored, ...fromBoards],
    today,
  );
  const openExternal = stored
    .filter(
      (c) =>
        c.source !== 'board' &&
        c.kind === '공모전·대회' &&
        applyStatus(c, today) !== '마감',
    )
    .map((c) => externalNotice(c, today));
  const latest = [...openExternal, ...board.latest].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  let report: Awaited<ReturnType<typeof sourceReport>> | null = null;
  if (db)
    try {
      report = await sourceReport(db, today);
    } catch {
      /* Table missing before migration. */
    }
  // Share of analysed records by source, boards and external sites together.
  const bySource: Record<string, number> = {};
  for (const n of result.notices) bySource[n.source] = (bySource[n.source] || 0) + 1;
  for (const c of stored)
    if (c.source !== 'board') bySource[c.sourceName] = (bySource[c.sourceName] || 0) + 1;
  const kindCounts: Record<string, number> = {};
  for (const n of result.notices) kindCounts[n.kind] = (kindCounts[n.kind] || 0) + 1;
  const firstSeen = Object.fromEntries(stored.map((c) => ['official:' + c.id, c.firstSeen]));
  return {
    ...board,
    latest,
    contestCards: contests.cards,
    contestStats: {
      ...contests.stats,
      stored: stored.filter((c) => c.source !== 'board').length,
      open: stored.filter((c) => c.kind === '공모전·대회' && applyStatus(c, today) === '접수 중').length,
      upcoming: stored.filter((c) => c.kind === '공모전·대회' && applyStatus(c, today) === '접수 예정').length,
      external: stored.filter((c) => c.source !== 'board').length,
      fromBoards: fromBoards.length,
      overrides,
    },
    backtest: {
      contests: summarizeBacktest(contests.backtest),
      contestRows: contests.backtest.slice(0, 50),
    },
    bySource,
    kindCounts,
    sourceRuns: report?.runs || [],
    externalCounts: report?.counts || [],
    wevityRun,
    contestsError,
    firstSeen,
    sources: result.sources,
    bodiesChecked: result.bodiesChecked,
    sampled: true,
    updatedAt: new Date().toISOString(),
  };
}
