import { addSource, listSources } from './db.ts';

/** Wevity's open and closed contest lists; the closed list builds history. */
export const DEFAULT_SOURCES = [
  { name: '위비티 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list', pages: 3 },
  { name: '위비티 마감 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list&mode=end', pages: 5 },
];

let done: Promise<void> | null = null;
export function ensureDefaults() {
  done ??= (async () => {
    const have = new Set((await listSources()).map((s) => s.url));
    for (const s of DEFAULT_SOURCES)
      if (!have.has(s.url))
        await addSource({ ...s, kind: 'wevity', category: 'contest', schoolId: null, pageParam: 'gp' });
  })();
  return done;
}
