// Predicts when a recurring notice will be posted next, from the dates it was
// posted in earlier years. Only series seen in two or more years are forecast,
// and every forecast keeps the past dates it came from.
import type { Posting } from './db.ts';
import { majorByKey } from './majors.ts';
import { forecastable } from './stage.ts';
import { addDays, daysBetween, todayKst, type Category } from './text.ts';

export type Occurrence = { year: number; date: string; title: string; url: string; applyEnd: string | null };
export type Forecast = {
  seriesKey: string;
  title: string; // expected title of the next notice
  lastTitle: string;
  category: Category;
  sourceName: string;
  schoolId: string | null;
  organizer: string | null;
  basis: 'posted' | 'deadline';
  /** Every past date is the day applications opened, not the day a notice went up. */
  opens: boolean;
  history: Occurrence[];
  /** Expected posting (or deadline) window in the target year. */
  start: string;
  end: string;
  expected: string;
  /** Expected application deadline when past deadlines are known. */
  deadline: string | null;
  confidence: 'high' | 'medium' | 'low';
  note: string;
  /** The window has passed this cycle and no notice has been seen yet. */
  late: boolean;
};
export type Skipped = { seriesKey: string; title: string; reason: string };

/** Day offset from Jan 1 (no leap shift: Mar 1 is always 59). */
const dayOfYear = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return daysBetween('2001-01-01', `2001-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
};
const fromDayOfYear = (year: number, n: number) => {
  const md = addDays('2001-01-01', ((n % 365) + 365) % 365).slice(5);
  const v = `${year + Math.floor(n / 365)}-${md}`;
  return v;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

/** 제5회, 5회, 5기. Without 제 it must stand alone ("10기가" is no edition). */
const EDITION = /제\s*(\d+)\s*(회|기)|(?<!\d)(\d{1,3})\s*(회|기)(?![\p{L}\p{N}])/gu;
const editionOf = (title: string) => {
  const m = [...title.matchAll(EDITION)][0];
  return m ? Number(m[1] ?? m[3]) : null;
};
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/**
 * How far the edition moves in a year, from the last two that state one: some
 * groups recruit twice a year. One when only one is known; null when the
 * number did not move with the years, so the next one cannot be told.
 */
function editionsPerYear(calls: { year: number; title: string }[]): number | null {
  const known = calls.map((c) => ({ year: c.year, n: editionOf(c.title) })).filter((c) => c.n !== null);
  if (known.length < 2) return 1;
  const [a, b] = known.slice(-2);
  const step = (b.n! - a.n!) / (b.year - a.year);
  return Number.isInteger(step) && step > 0 ? step : null;
}

/** The last title moved forward: years and editions advance, old dates drop. */
export function nextTitle(title: string, years: number, perYear: number | null = 1) {
  const later = (n: string) => Number(n) + years * (perYear ?? 0);
  return title
    .replace(/\s*\((?:~|∼)?[^()]*\d{1,2}\s*[./월]\s*\d{1,2}[^()]*\)/g, '')
    .replace(/^\s*\[?(?:마감|연장|재공고)\]?\s*/, '')
    .replace(/(20\d{2})(?!\d)/g, (y) => String(Number(y) + years))
    .replace(EDITION, (_, n, u, bare, unit) => (perYear === null ? '' : n ? `제${later(n)}${u}` : `${later(bare)}${unit}`))
    .replace(/\b(\d{1,3})(?:st|nd|rd|th)\b/gi, (_, n) => (perYear === null ? '' : ordinal(later(n))))
    .replace(/\s+/g, ' ')
    .trim();
}

/** A window this wide says nothing useful: the date moved, it did not drift. */
const MAX_SPREAD = 90;

/** How long a missed window stays up as "late" before the next year's is shown. */
export const LATE_DAYS = 30;

function callsBySeries(postings: Posting[]): Posting[][] {
  const bySeries = new Map<string, Posting[]>();
  for (const p of postings) {
    if (p.followUp || !p.seriesKey || p.seriesKey.length < 3) continue;
    // Results, minutes and rule changes recur too, but nobody prepares for them.
    if (!forecastable(p.title, p.schoolId !== null)) continue;
    const k = `${p.schoolId ?? ''}|${p.seriesKey}`;
    if (!bySeries.has(k)) bySeries.set(k, []);
    bySeries.get(k)!.push(p);
  }
  return [...bySeries.values()];
}

export function forecastSeries(
  postings: Posting[],
  today = todayKst(),
): { forecasts: Forecast[]; skipped: Skipped[] } {
  const forecasts: Forecast[] = [];
  const skipped: Skipped[] = [];
  for (const group of callsBySeries(postings)) {
    // Opening dates are the best signal; Wevity lists only give deadlines.
    const posted = group.filter((p) => p.postedAt || p.applyStart);
    const bases: Forecast['basis'][] = posted.length < 2 ? ['deadline'] : ['posted'];
    // Some calls open on a different day each year but close on the same one.
    if (posted.length >= 2 && posted.every((p) => p.applyEnd)) bases.push('deadline');
    const tries = bases.map((basis) => forecastGroup(group, posted, basis, today));
    const f = tries.find((r): r is Forecast => !!r && 'basis' in r);
    const why = tries.find((r): r is Skipped => !!r && 'reason' in r);
    if (f) forecasts.push(f);
    else if (why) skipped.push(why);
  }
  forecasts.sort((a, b) => a.start.localeCompare(b.start));
  return { forecasts, skipped };
}

/** The forecast one series supports on this basis, why it supports none, or null when it was seen only once. */
function forecastGroup(group: Posting[], posted: Posting[], basis: Forecast['basis'], today: string): Forecast | Skipped | null {
  const dated = (basis === 'posted' ? posted : group.filter((p) => p.applyEnd)).map((p) => ({
    p,
    date: (basis === 'posted' ? p.applyStart || p.postedAt : p.applyEnd)!,
  }));
  if (dated.length < 2) return null;
  dated.sort((a, b) => a.date.localeCompare(b.date));
  const latest = dated[dated.length - 1].p;

  // Dates within 90 days are one occurrence (reposts, extensions). Two
  // occurrences closer than ~9 months mean it is not a yearly event.
  const occ: typeof dated = [];
  for (const d of dated) {
    const last = occ[occ.length - 1];
    if (!last || daysBetween(last.date, d.date) > 90) occ.push(d);
    else if (!last.p.applyEnd && d.p.applyEnd) last.p = { ...last.p, applyEnd: d.p.applyEnd };
  }
  if (occ.length < 2) return null;
  if (occ.some((d, i) => i > 0 && daysBetween(occ[i - 1].date, d.date) < 270)) {
    return { seriesKey: latest.seriesKey, title: latest.title, reason: '한 해에 여러 번 열려서 연 단위로 예상하지 않아요' };
  }

  // Day-of-year values, unwrapped so late December and early January sit together.
  let days = occ.map((d) => dayOfYear(d.date));
  const wrap = Math.max(...days) - Math.min(...days) > 182;
  if (wrap) days = days.map((d) => (d < 182 ? d + 365 : d));
  // The "cycle year" an occurrence belongs to (Jan 3 after a wrap counts for the year before).
  const cycles = occ.map((d, i) => Number(d.date.slice(0, 4)) - (days[i] >= 365 ? 1 : 0));
  const history: Occurrence[] = occ.map((d, i) => ({
    year: cycles[i],
    date: d.date,
    title: d.p.title,
    url: d.p.url,
    applyEnd: d.p.applyEnd,
  }));
  const mid = median(days);
  const spread = Math.max(...days) - Math.min(...days);
  if (spread > MAX_SPREAD) {
    return { seriesKey: latest.seriesKey, title: latest.title, reason: '해마다 시기가 크게 달라 예상하지 않아요' };
  }
  const pad = history.length >= 3 ? 3 : 7;
  const lo = Math.min(...days) - pad;
  const hi = Math.max(...days) + pad;

  // Target the next window that has not already ended or already been posted.
  const lastYear = Math.max(...cycles);
  let year = lastYear + 1;
  // A later call may be known by its deadline alone (lists give no opening
  // date). It is that year's call, so expect the one after it.
  // Calls with an opening date are already placed in a year by it.
  const unplaced = basis === 'posted' ? group.filter((p) => !posted.includes(p)) : group;
  const newest = unplaced.reduce((m, p) => (p.applyEnd && p.applyEnd > m ? p.applyEnd : m), '');
  while (newest && newest >= addDays(fromDayOfYear(year, lo), -45) && year <= lastYear + 2) year++;
  const seen = year - 1;
  // A window that ended in the last few weeks with nothing posted stays up
  // as "late" so people check the board, instead of jumping a year ahead.
  const late = fromDayOfYear(year, hi) < today && daysBetween(fromDayOfYear(year, hi), today) <= LATE_DAYS;
  if (!late) while (fromDayOfYear(year, hi) < today) year++;
  if (year > seen + 2) {
    return { seriesKey: latest.seriesKey, title: latest.title, reason: `${seen}년 이후 기록이 없어서 예상하지 않아요` };
  }

  let deadline: string | null = null;
  if (basis === 'posted') {
    const lens = history.filter((h) => h.applyEnd).map((h) => daysBetween(h.date, h.applyEnd!));
    const ok = lens.filter((n) => n >= 0 && n <= 120);
    if (ok.length) deadline = addDays(fromDayOfYear(year, mid), median(ok));
    // Openings that vary by more than the call lasts say nothing about its end.
    if (deadline && deadline <= fromDayOfYear(year, hi)) deadline = null;
  }
  const confidence: Forecast['confidence'] =
    history.length >= 3 && spread <= 14 ? 'high' : spread <= 31 ? 'medium' : 'low';
  const opens = basis === 'posted' && occ.every((d) => d.p.applyStart);
  const what = basis === 'deadline' ? '마감' : opens ? '접수 시작' : '게시';
  const major = majorByKey(latest.seriesKey);
  return {
    seriesKey: latest.seriesKey,
    title: major ? `${year} ${major.name}` : nextTitle(occ[occ.length - 1].p.title, year - cycles[cycles.length - 1], editionsPerYear(history)),
    lastTitle: occ[occ.length - 1].p.title,
    category: latest.category,
    sourceName: latest.sourceName,
    schoolId: latest.schoolId,
    organizer: major?.host ?? [...dated].reverse().find((d) => d.p.organizer)?.p.organizer ?? null,
    basis,
    opens,
    history: history.sort((a, b) => b.year - a.year),
    start: fromDayOfYear(year, lo),
    end: fromDayOfYear(year, hi),
    expected: fromDayOfYear(year, mid),
    deadline,
    confidence,
    note: `과거 ${history.length}년 동안 ${what}일 차이 최대 ${spread}일`,
    late,
  };
}
