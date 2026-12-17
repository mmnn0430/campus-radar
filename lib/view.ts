// Data for the pages: forecasts, open calls and a month timeline, filtered
// by the student's school and chosen categories.
import { cookies } from 'next/headers';
import { listPostings, type Posting } from './db.ts';
import { forecastSeries, type Forecast } from './forecast.ts';
import { ensureDefaults } from './setup.ts';
import { SCHOOLS } from './schools.ts';
import { addDays, CATEGORIES, isCategory, todayKst, type Category } from './text.ts';

export const LEAD_DAYS = 14;

export async function currentSchool(): Promise<string | null> {
  const v = (await cookies()).get('school')?.value;
  return v && SCHOOLS.some((s) => s.id === v) ? v : null;
}

export function parseCats(v: string | string[] | undefined): Category[] {
  const list = (Array.isArray(v) ? v : (v || '').split(',')).filter(isCategory);
  return list.length ? list : (Object.keys(CATEGORIES) as Category[]);
}

export type Dashboard = {
  today: string;
  forecasts: Forecast[];
  prepareNow: Forecast[];
  open: Posting[];
  months: { month: string; items: ({ kind: 'forecast'; f: Forecast } | { kind: 'deadline'; p: Posting })[] }[];
  counts: { postings: number; series: number };
};

export async function dashboard(
  schoolId: string | null,
  cats: Category[],
  { owner = null, today = todayKst() }: { owner?: string | null; today?: string } = {},
): Promise<Dashboard> {
  await ensureDefaults();
  const all = await listPostings({ schoolId, owner });
  const { forecasts: allF } = forecastSeries(all, today);
  const forecasts = allF.filter((f) => cats.includes(f.category));
  const prepareNow = forecasts.filter((f) => addDays(f.start, -LEAD_DAYS - 30) <= today && f.end >= today);
  const open = all
    .filter((p) => cats.includes(p.category) && !p.followUp && p.applyEnd && p.applyEnd >= today)
    .sort((a, b) => a.applyEnd!.localeCompare(b.applyEnd!));
  const horizon = addDays(today, 365);
  const months = new Map<string, Dashboard['months'][number]['items']>();
  const put = (date: string, item: Dashboard['months'][number]['items'][number]) => {
    const m = date.slice(0, 7);
    if (!months.has(m)) months.set(m, []);
    months.get(m)!.push(item);
  };
  for (const f of forecasts) if (f.start <= horizon) put(f.start < today ? today : f.start, { kind: 'forecast', f });
  for (const p of open) if (p.applyEnd! <= horizon) put(p.applyEnd!, { kind: 'deadline', p });
  return {
    today,
    forecasts,
    prepareNow,
    open,
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, items]) => ({ month, items })),
    counts: { postings: all.length, series: allF.length },
  };
}
