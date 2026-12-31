// Collection rules that keep the app on the right side of copyright, site
// terms and server load:
//  - Only facts are stored: title, dates, organizer and a link back to the
//    original. For open contests run by institutions, and for contests that come
//    back every year, the notice page is opened once for its application period
//    (and prize and home page, for institutions; lib/collect.ts, collectPeriods).
//    Notice bodies, posters and attachments are never kept.
//  - Hosts whose terms forbid automated collection are never fetched.
//  - Each host's robots.txt is honoured for our user agent.
//  - A site owner's removal request blocks the host and deletes what it gave us.

export const USER_AGENT = 'CampusRadar/0.2 (+https://github.com/mmnn0430/campus-radar)';
export const BOT_NAME = 'campusradar';

/** Sites whose terms forbid automated collection. Link and manual entry only. */
export const NO_AUTOMATION: { host: RegExp; name: string; reason: string }[] = [
  { host: /(^|\.)linkareer\.com$/, name: '링커리어', reason: '이용약관이 자동 접속 프로그램을 이용한 수집을 금지해요' },
  { host: /(^|\.)thinkcontest\.com$/, name: '씽굿', reason: '자동 수집 허용 여부를 확인하지 못했어요' },
  { host: /(^|\.)campuspick\.com$/, name: '캠퍼스픽', reason: '자동 수집 허용 여부를 확인하지 못했어요' },
  { host: /(^|\.)detizen\.com$/, name: '대티즌', reason: '자동 수집 허용 여부를 확인하지 못했어요' },
  { host: /(^|\.)allcon\.or\.kr$/, name: '올콘', reason: '자동 수집 허용 여부를 확인하지 못했어요' },
];
export function automationBlocked(host: string) {
  return NO_AUTOMATION.find((r) => r.host.test(host.toLowerCase())) ?? null;
}

/** Shortest gap between automatic runs of one source. */
export const MIN_RUN_GAP_MS = 6 * 3600_000;
/** Pause between two requests to the same host. */
export const REQUEST_GAP_MS = 1500;

type Group = { agents: string[]; rules: { allow: boolean; path: string }[] };

/** Parses robots.txt into user-agent groups. */
export function parseRobots(txt: string): Group[] {
  const groups: Group[] = [];
  let cur: Group | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ allow: key === 'allow', path: val });
    }
  }
  return groups;
}

const toRegex = (p: string) =>
  new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));

/** Whether robots.txt lets our bot fetch this path (longest matching rule wins). */
export function robotsAllows(txt: string, pathWithQuery: string, agent = BOT_NAME) {
  const groups = parseRobots(txt);
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  let best: { allow: boolean; len: number } | null = null;
  for (const g of use)
    for (const r of g.rules) {
      if (!r.path) continue; // "Disallow:" with nothing means allow all
      if (toRegex(r.path).test(pathWithQuery)) {
        const len = r.path.length;
        if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
      }
    }
  return best ? best.allow : true;
}

const robotsCache = new Map<string, { at: number; txt: string | null }>();
/** Fetches and caches robots.txt for a day. A missing file allows everything. */
export async function checkRobots(url: string, fetcher: (u: string) => Promise<string>): Promise<{ ok: boolean; reason?: string }> {
  const u = new URL(url);
  const key = u.origin;
  let hit = robotsCache.get(key);
  if (!hit || Date.now() - hit.at > 86_400_000) {
    let txt: string | null = null;
    try {
      txt = await fetcher(`${u.origin}/robots.txt`);
    } catch (e) {
      // 4xx: no rules. Anything else: unknown, so stay away this time.
      if (!/HTTP 4\d\d/.test((e as Error).message)) return { ok: false, reason: 'robots.txt를 확인하지 못해 이번에는 건너뛰었어요' };
    }
    hit = { at: Date.now(), txt };
    robotsCache.set(key, hit);
  }
  if (hit.txt && !robotsAllows(hit.txt, u.pathname + u.search))
    return { ok: false, reason: '사이트의 robots.txt가 이 주소의 자동 수집을 허용하지 않아요' };
  return { ok: true };
}
export function clearRobotsCache() {
  robotsCache.clear();
}

/** Limits for boards that anyone can connect for themselves. */
export const PERSONAL = {
  /** Boards one browser can connect. */
  perPerson: 5,
  /** Pages read from a personal board (a few years of notices on most boards). */
  maxPages: 10,
  /** Personal boards across the whole site, so the daily run can still reach them all. */
  total: 300,
  /** Shortest gap between two "fetch now" presses on one personal board. */
  refreshGapMs: 30 * 60_000,
};
