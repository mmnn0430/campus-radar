import { todayKST } from './campus';
import { analyzeContests } from './contest-forecast';
import { loadContests, type DB } from './contest-store';

// Contest cards from stored data only (no board re-collection): used by the
// calendar feed and the scheduled alert run.
export async function storedCards(db: DB, today = todayKST()) {
  const stored = await loadContests(db);
  const firstSeen = new Map(stored.map((c) => ['official:' + c.id, c.firstSeen]));
  return { ...analyzeContests(stored, today), firstSeen };
}
