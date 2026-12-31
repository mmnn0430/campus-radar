// Data for the pages: forecasts, open calls and a month timeline, filtered
// by the student's school, chosen categories, search and what they hid.
import { gunzipSync, gzipSync } from 'node:zlib';
import { cookies } from 'next/headers';
import { unstable_cache } from 'next/cache';
import {
  countOwned, countShared, EVERYONE, interestsFor, listCurrent, listOwnPostings, marksFor, mutedWords, savedFor, searchShared, type Posting, type Saved,
} from './db.ts';
import { dedupePostings } from './dedupe.ts';
import { forecastSeries, type Forecast } from './forecast.ts';
import { confirmedCalls, majorByKey, majorKey, MAJORS, type Major } from './majors.ts';
import { isInstitutionContest } from './orgs.ts';
import { LEAD_DAYS } from './stage.ts';
import { matches, refine, type Choices, type Refined } from './refine.ts';
import { ensureDefaults } from './setup.ts';
import { SCHOOLS } from './schools.ts';
import { addDays, CATEGORIES, daysBetween, isCategory, todayKst, type Category } from './text.ts';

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
const packedPostings = unstable_cache(
  // A cache entry may hold 2 MB. Notices repeat the same words and links, so
  // they shrink to a fraction of that.
  async (schoolId: string | null, today: string) =>
    gzipSync(JSON.stringify(await listCurrent(schoolId, today, 'major:'))).toString('base64'),
  ['shared-postings-v3'],
  { tags: [POSTINGS_TAG], revalidate: 900 },
);
const sharedPostings = async (schoolId: string | null, today: string): Promise<Posting[]> =>
  JSON.parse(gunzipSync(Buffer.from(await packedPostings(schoolId, today), 'base64')).toString());
const sharedCount = unstable_cache(async (schoolId: string | null) => countShared(schoolId), ['shared-count-v1'], { tags: [POSTINGS_TAG], revalidate: 900 });
const everyoneChoices = unstable_cache(
  async () => ({ marks: [...(await marksFor(EVERYONE)).entries()], words: await mutedWords(EVERYONE) }),
  ['everyone-choices-v2'],
  { tags: [POSTINGS_TAG], revalidate: 900 },
);

async function choicesOf(owner: string | null): Promise<Choices> {
  const [all, mine, myWords] = await Promise.all([
    everyoneChoices(),
    owner ? marksFor(owner) : Promise.resolve(new Map()),
    owner ? mutedWords(owner) : Promise.resolve([] as string[]),
  ]);
  return { mine, everyone: new Map(all.marks), myWords, everyoneWords: all.words };
}

/**
 * Every current notice this person can see (open now, or seen in more than one
 * year), split into kept and hidden. Older one-off notices answer searches only.
 */
export async function visiblePostings(schoolId: string | null, owner: string | null, today = todayKst()): Promise<Refined> {
  await ensureDefaults();
  const [shared, own, choices] = await Promise.all([
    sharedPostings(schoolId, today),
    owner && (await countOwned(owner)) > 0 ? listOwnPostings(owner, schoolId) : Promise.resolve([] as Posting[]),
    choicesOf(owner),
  ]);
  return refine([...dedupePostings([...shared, ...own]), ...confirmedCalls()], choices);
}

/** One application period of a listed contest, put together from every notice about it. */
export type Call = { start: string | null; end: string | null; title: string; url: string };
export type MajorStatus = {
  major: Major;
  /** Newest first. */
  calls: Call[];
  open: Posting | null;
  forecast: Forecast | null;
  /** Why there is no forecast. */
  why: string | null;
};
/** Applications have not opened yet, as far as the notice or its list says. */
export const notYetOpen = (p: Posting, today: string) => (p.applyStart ? p.applyStart > today : p.upcoming);

function callsOf(rows: Posting[]): Call[] {
  const at = (p: Posting) => (p.applyEnd ?? p.applyStart ?? p.postedAt)!;
  const out: Call[] = [];
  for (const p of rows.filter((r) => !r.followUp && (r.applyEnd || r.applyStart || r.postedAt)).sort((a, b) => at(b).localeCompare(at(a)))) {
    const last = out[out.length - 1];
    const same = last && daysBetween(at(p), (last.end ?? last.start)!) <= 90;
    if (same) last.start ??= p.applyStart;
    else out.push({ start: p.applyStart ?? (p.applyEnd ? null : p.postedAt), end: p.applyEnd, title: p.title, url: p.url });
  }
  return out;
}

export type Dashboard = {
  today: string;
  forecasts: Forecast[];
  prepareNow: Forecast[];
  open: Posting[];
  months: { month: string; items: ({ kind: 'forecast'; f: Forecast } | { kind: 'deadline'; p: Posting })[] }[];
  counts: { postings: number; series: number; allSeries: number; hidden: number };
  /** Numbers for the summary at the top: all categories, before search. */
  summary: { dueThisWeek: number; prepare: number; openingSoon: number; saved: number };
  saved: Tracked[];
  savedKeys: Set<string>;
  interests: string[];
  interestHits: { open: Posting[]; forecasts: Forecast[] };
  /** Contests run by national bodies and associations. */
  institutions: { open: Posting[]; forecasts: Forecast[]; majors: MajorStatus[] };
  /** Closed notices matching the search, so an empty result still shows when it last ran. */
  past: Posting[];
};

/** A saved notice and where it stands now: open, expected, or neither. */
export type Tracked = Saved & { open: Posting | null; forecast: Forecast | null };
export const savedKey = (seriesKey: string, schoolId: string | null) => `${seriesKey}|${schoolId ?? ''}`;

/** Open calls, each once: the same call often comes from two lists (open and closed). */
function openCalls(kept: Posting[], today: string) {
  const seen = new Set<string>();
  return kept
    .filter((p) => !p.followUp && p.applyEnd && p.applyEnd >= today)
    .sort((a, b) => a.applyEnd!.localeCompare(b.applyEnd!))
    .filter((p) => {
      const k = `${p.seriesKey}|${p.applyEnd}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

export async function dashboard(
  schoolId: string | null,
  cats: Category[],
  { owner = null, today = todayKst(), q = '' }: { owner?: string | null; today?: string; q?: string } = {},
): Promise<Dashboard> {
  const { kept, hidden } = await visiblePostings(schoolId, owner, today);
  const { forecasts: allF, skipped } = forecastSeries(kept, today);
  const forecasts = allF.filter((f) => cats.includes(f.category) && (!q || matches({ title: `${f.title} ${f.lastTitle}`, organizer: f.organizer, sourceName: f.sourceName }, q)));
  // Start preparing within the next month, or already in the window, or late.
  const prepareNow = forecasts.filter((f) => f.late || (addDays(prepDate(f), -30) <= today && f.end >= today));
  const allOpen = openCalls(kept, today);
  const openOnce = allOpen.filter((p) => cats.includes(p.category) && (!q || matches(p, q)));
  const [savedRows, interests] = owner ? await Promise.all([savedFor(owner), interestsFor(owner)]) : [[] as Saved[], [] as string[]];
  const saved: Tracked[] = savedRows.map((s) => ({
    ...s,
    open: allOpen.find((p) => p.seriesKey === s.seriesKey && p.schoolId === s.schoolId) ?? null,
    forecast: allF.find((f) => f.seriesKey === s.seriesKey && f.schoolId === s.schoolId) ?? null,
  }));
  const hit = (title: string, sourceName: string, organizer: string | null) =>
    interests.some((w) => matches({ title, organizer, sourceName }, w));
  const shownOpen = new Set(openOnce.map((p) => p.id));
  let past: Posting[] = [];
  if (q) {
    // The archive is searched where it is stored; `kept` holds only current notices.
    const words = q.normalize('NFKC').split(/\s+/).filter(Boolean);
    const found = refine(dedupePostings(await searchShared(schoolId, words)), await choicesOf(owner)).kept;
    const own = kept.filter((p) => p.id < 0 || (p.sourceId !== null && !found.some((f) => f.id === p.id)));
    past = [...found, ...own]
      .filter((p) => cats.includes(p.category) && !shownOpen.has(p.id) && matches(p, q))
      .sort((a, b) => (b.postedAt ?? b.applyEnd ?? '').localeCompare(a.postedAt ?? a.applyEnd ?? ''))
      .slice(0, 8);
  }
  const isInstitution = (p: Pick<Posting, 'title' | 'organizer' | 'schoolId' | 'seriesKey'>) =>
    p.schoolId === null && (!!majorByKey(p.seriesKey) || isInstitutionContest(p));
  const majors = MAJORS.flatMap((major): MajorStatus[] => {
    const key = majorKey(major);
    const rows = kept.filter((p) => p.seriesKey === key);
    if (!rows.length && major.past.length) return []; // hidden by this person or the admin
    const calls = callsOf(rows);
    const forecast = allF.find((f) => f.seriesKey === key) ?? null;
    return [{
      major,
      calls,
      open: allOpen.find((p) => p.seriesKey === key) ?? null,
      forecast,
      why: forecast ? null
        : skipped.find((s) => s.seriesKey === key)?.reason
          ?? (calls.length ? '지난 일정이 한 해 치뿐이라 아직 예상하지 않아요' : '지난 접수 기간을 아직 확인하지 못했어요'),
    }];
  });
  const institutions = {
    open: allOpen.filter(isInstitution),
    forecasts: allF.filter((f) => isInstitution({ title: f.lastTitle, organizer: f.organizer, schoolId: f.schoolId, seriesKey: f.seriesKey })),
    majors,
  };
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
    summary: {
      dueThisWeek: allOpen.filter((p) => p.applyEnd! <= addDays(today, 7)).length,
      prepare: allF.filter((f) => f.late || (addDays(prepDate(f), -30) <= today && f.end >= today)).length,
      openingSoon: allF.filter((f) => !f.late && f.start <= addDays(today, 30) && f.end >= today).length,
      saved: saved.length,
    },
    saved,
    savedKeys: new Set(saved.map((s) => savedKey(s.seriesKey, s.schoolId))),
    interests,
    interestHits: {
      open: allOpen.filter((p) => hit(p.title, p.sourceName, p.organizer)),
      forecasts: allF.filter((f) => hit(f.title, f.sourceName, f.organizer)),
    },
    institutions,
    past,
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, items]) => ({ month, items })),
    counts: { postings: await sharedCount(schoolId), series: forecasts.length, allSeries: allF.length, hidden: new Set(hidden.map((h) => h.p.seriesKey)).size },
  };
}
