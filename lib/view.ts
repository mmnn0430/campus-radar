// Data for the pages: forecasts, open calls and a month timeline, filtered
// by the student's school, chosen categories, search and what they hid.
import { cookies } from 'next/headers';
import { unstable_cache } from 'next/cache';
import { countOwned, EVERYONE, listOwnPostings, listPostings, marksFor, mutedWords, type Posting } from './db.ts';
import { dedupePostings } from './dedupe.ts';
import { forecastSeries, type Forecast } from './forecast.ts';
import { LEAD_DAYS } from './stage.ts';
import { matches, refine, type Choices, type Refined } from './refine.ts';
import { ensureDefaults } from './setup.ts';
import { SCHOOLS } from './schools.ts';
import { addDays, CATEGORIES, isCategory, todayKst, type Category } from './text.ts';

/** The day to start preparing for a forecast notice. */
export const prepDate = (f: Forecast) => addDays(f.start, -LEAD_DAYS[f.category]);
export { LEAD_DAYS };
export const POSTINGS_TAG = 'postings';

export async function currentSchool(): Promise<string | null> {
  const v = (await cookies()).get('school')?.value;
  return v && SCHOOLS.some((s) => s.id === v) ? v : null;
}

export function parseCats(v: string | string[] | undefined): Category[] {
  const list = (Array.isArray(v) ? v : (v || '').split(',')).filter(isCategory);
  return list.length ? list : (Object.keys(CATEGORIES) as Category[]);
}

/**
 * Shared postings change only when a board is read or the admin edits them,
 * so they are cached between requests (cleared by revalidateTag on change).
 */
const sharedPostings = unstable_cache(
  async (schoolId: string | null) => listPostings({ schoolId, owner: null }),
  ['shared-postings-v1'],
  { tags: [POSTINGS_TAG], revalidate: 900 },
);
const everyoneChoices = unstable_cache(
  async () => ({ marks: [...(await marksFor(EVERYONE)).entries()], words: await mutedWords(EVERYONE) }),
  ['everyone-choices-v1'],
  { tags: [POSTINGS_TAG], revalidate: 900 },
);

/** Every posting this person can see, split into kept and hidden. */
export async function visiblePostings(schoolId: string | null, owner: string | null): Promise<Refined> {
  await ensureDefaults();
  const [shared, own, all, mine, myWords] = await Promise.all([
    sharedPostings(schoolId),
    owner && (await countOwned(owner)) > 0 ? listOwnPostings(owner, schoolId) : Promise.resolve([] as Posting[]),
    everyoneChoices(),
    owner ? marksFor(owner) : Promise.resolve(new Map()),
    owner ? mutedWords(owner) : Promise.resolve([] as string[]),
  ]);
  const choices: Choices = { mine, everyone: new Map(all.marks), myWords, everyoneWords: all.words };
  return refine(dedupePostings([...shared, ...own]), choices);
}

export type Dashboard = {
  today: string;
  forecasts: Forecast[];
  prepareNow: Forecast[];
  open: Posting[];
  months: { month: string; items: ({ kind: 'forecast'; f: Forecast } | { kind: 'deadline'; p: Posting })[] }[];
  counts: { postings: number; series: number; allSeries: number; hidden: number };
};

export async function dashboard(
  schoolId: string | null,
  cats: Category[],
  { owner = null, today = todayKst(), q = '' }: { owner?: string | null; today?: string; q?: string } = {},
): Promise<Dashboard> {
  const { kept, hidden } = await visiblePostings(schoolId, owner);
  const { forecasts: allF } = forecastSeries(kept, today);
  const forecasts = allF.filter((f) => cats.includes(f.category) && (!q || matches({ title: f.title, organizer: null, sourceName: f.sourceName }, q)));
  // Start preparing within the next month, or already in the window, or late.
  const prepareNow = forecasts.filter((f) => f.late || (addDays(prepDate(f), -30) <= today && f.end >= today));
  const open = kept
    .filter((p) => cats.includes(p.category) && !p.followUp && p.applyEnd && p.applyEnd >= today && (!q || matches(p, q)))
    .sort((a, b) => a.applyEnd!.localeCompare(b.applyEnd!));
  // The same call often comes from two lists (open and closed); show it once.
  const seen = new Set<string>();
  const openOnce = open.filter((p) => {
    const k = `${p.seriesKey}|${p.applyEnd}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const horizon = addDays(today, 365);
  const months = new Map<string, Dashboard['months'][number]['items']>();
  const put = (date: string, item: Dashboard['months'][number]['items'][number]) => {
    const m = date.slice(0, 7);
    if (!months.has(m)) months.set(m, []);
    months.get(m)!.push(item);
  };
  for (const f of forecasts) if (f.start <= horizon) put(f.start < today ? today : f.start, { kind: 'forecast', f });
  for (const p of openOnce) if (p.applyEnd! <= horizon) put(p.applyEnd!, { kind: 'deadline', p });
  return {
    today,
    forecasts,
    prepareNow,
    open: openOnce,
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, items]) => ({ month, items })),
    counts: { postings: kept.length, series: forecasts.length, allSeries: allF.length, hidden: new Set(hidden.map((h) => h.p.seriesKey)).size },
  };
}
