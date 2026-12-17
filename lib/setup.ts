import { addSource, listSources, setDepth } from './db.ts';

/** Wevity's open and closed contest lists; the closed list builds history. */
export const DEFAULT_SOURCES = [
  { name: '위비티 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list', pages: 3 },
  // Read back about four years once (the run stops at that age), a little each day.
  { name: '위비티 마감 공모전', url: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=list&mode=end', pages: 1500 },
];

let done: Promise<void> | null = null;
export function ensureDefaults() {
  done ??= (async () => {
    const have = new Map((await listSources()).map((s) => [s.url, s]));
    for (const s of DEFAULT_SOURCES) {
      const old = have.get(s.url);
      if (!old) await addSource({ ...s, kind: 'wevity', category: 'contest', schoolId: null, pageParam: 'gp' });
      else if (old.pages < s.pages) await setDepth(old.id, s.pages);
    }
  })();
  return done;
}
