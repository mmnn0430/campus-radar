import { addSource, getMeta, listSources, rekey, setDepth, setMeta } from './db.ts';
import { keyFor, majorKey, majorOf, MAJORS_VERSION } from './majors.ts';

const WEVITY = 'https://www.wevity.com/?c=find&s=1';
/**
 * Wevity's contest lists. The lists by organizer type come first: contests
 * run by government, public bodies and associations matter most here, and the
 * list of everything buries them. Each "closed" list is read back once, as far
 * as the site keeps it, so a contest seen in two years can be forecast.
 */
export const DEFAULT_SOURCES = [
  { name: '위비티 정부·공공기관', url: `${WEVITY}&gub=3&cidx=6`, pages: 12, priority: 1 },
  { name: '위비티 공기업', url: `${WEVITY}&gub=3&cidx=7`, pages: 12, priority: 1 },
  { name: '위비티 협회·재단', url: `${WEVITY}&gub=3&cidx=37`, pages: 12, priority: 1 },
  { name: '위비티 정부·공공기관 마감', url: `${WEVITY}&gub=3&cidx=6&mode=end`, pages: 1500, priority: 1 },
  { name: '위비티 공기업 마감', url: `${WEVITY}&gub=3&cidx=7&mode=end`, pages: 1500, priority: 1 },
  { name: '위비티 협회·재단 마감', url: `${WEVITY}&gub=3&cidx=37&mode=end`, pages: 1500, priority: 1 },
  { name: '위비티 공모전', url: `${WEVITY}&gub=1&gbn=list`, pages: 12, priority: 0 },
  { name: '위비티 마감 공모전', url: `${WEVITY}&gub=1&gbn=list&mode=end`, pages: 1500, priority: 0 },
];
const PRIORITY = new Map(DEFAULT_SOURCES.map((s) => [s.url, s.priority]));
/** Higher is read first. */
export const priorityOf = (url: string) => PRIORITY.get(url) ?? 0;

let done: Promise<void> | null = null;
export function ensureDefaults() {
  done ??= (async () => {
    const have = new Map((await listSources()).map((s) => [s.url, s]));
    for (const { priority: _, ...s } of DEFAULT_SOURCES) {
      const old = have.get(s.url);
      if (!old) await addSource({ ...s, kind: 'wevity', category: 'contest', schoolId: null, pageParam: 'gp' });
      else if (old.pages < s.pages) await setDepth(old.id, s.pages);
    }
    await applyMajors();
  })().catch((e) => {
    done = null; // try again on the next request
    throw e;
  });
  return done;
}

/** Lines stored notices up with the contest list and the key rules whenever either changes. */
export async function applyMajors() {
  // A preview of a branch uses the live database, whose site still runs the old rules.
  if (process.env.VERCEL_ENV === 'preview') return;
  if ((await getMeta('majors')) === MAJORS_VERSION) return;
  await rekey((title) => keyFor(title, null), (old) => {
    const m = majorOf(old);
    return m ? majorKey(m) : null;
  });
  await setMeta('majors', MAJORS_VERSION);
}
