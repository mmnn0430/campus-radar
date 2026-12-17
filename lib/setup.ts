import { addSource, getDb, listSources } from './db.ts';

/** Wevity's open and closed contest lists; the closed list builds history. */
export const DEFAULT_SOURCES = [
  { name: '위비티 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list', pages: 3 },
  { name: '위비티 마감 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list&mode=end', pages: 15 },
];

let done = false;
export function ensureDefaults() {
  if (done) return;
  getDb();
  const have = new Set(listSources().map((s) => s.url));
  for (const s of DEFAULT_SOURCES)
    if (!have.has(s.url))
      addSource({ ...s, kind: 'wevity', category: 'contest', schoolId: null, pageParam: 'gp' });
  done = true;
}
