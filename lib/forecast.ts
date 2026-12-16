import { DAY, iso } from './campus';

// A predicted date range for one kind of date (게시일, 접수 시작일, 마감일).
export type DateWindow = {
  from: string;
  to: string;
  // Single best date. Absent when only two records exist: then the observed
  // period itself is the answer, not one invented date.
  center: string | null;
  records: number;
  // Largest gap between any two observed years, in days.
  rangeDays: number;
  text: string;
};

const dayOfYear = (date: string) =>
  (+new Date(`2001${date.slice(4)}`) - +new Date('2001-01-01')) / DAY;
const fromDayOfYear = (year: number, doy: number) => {
  const d = new Date(Date.UTC(year, 0, 1) + Math.round(doy) * DAY);
  return iso(d);
};
// Phrase a date like people talk about it: 3월 초 / 중순 / 하순.
export function period(date: string) {
  const m = Number(date.slice(5, 7)),
    d = Number(date.slice(8, 10));
  return `${m}월 ${d <= 10 ? '초' : d <= 20 ? '중순' : '하순'}`;
}
export function periodRange(from: string, to: string) {
  const a = period(from),
    b = period(to);
  return a === b ? a : `${a}~${b}`;
}

// Unwrap the year boundary so 12-28 and 01-03 are 6 days apart.
function unwrap(days: number[]) {
  const anchor = days[days.length - 1];
  return days.map((d) =>
    d - anchor > 183 ? d - 365 : anchor - d > 183 ? d + 365 : d,
  );
}

// dates must be sorted oldest → newest, one per year.
export function dateWindow(
  dates: string[],
  targetYear: number,
  label: string,
): DateWindow | null {
  if (dates.length < 2) return null;
  const days = unwrap(dates.map(dayOfYear));
  const min = Math.min(...days),
    max = Math.max(...days);
  const rangeDays = Math.round(max - min);
  if (dates.length === 2) {
    const from = fromDayOfYear(targetYear, min),
      to = fromDayOfYear(targetYear, max);
    return {
      from,
      to,
      center: null,
      records: 2,
      rangeDays,
      text: `과거에는 ${periodRange(from, to)}에 ${label} · 기록 2회`,
    };
  }
  // Newer years weigh more: a contest that moved recently keeps its new slot.
  const weights = days.map((_, i) => i + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const mean = days.reduce((s, d, i) => s + d * weights[i], 0) / total;
  const sd = Math.sqrt(
    days.reduce((s, d, i) => s + weights[i] * (d - mean) ** 2, 0) / total,
  );
  const half = Math.max(1, Math.round(sd));
  const from = fromDayOfYear(targetYear, mean - half),
    to = fromDayOfYear(targetYear, mean + half);
  return {
    from,
    to,
    center: fromDayOfYear(targetYear, mean),
    records: dates.length,
    rangeDays,
    text: `${periodRange(from, to)} ${label} 예상 · 기록 ${dates.length}회, 과거 변동 ${rangeDays}일`,
  };
}

export function variability(rangeDays: number) {
  return rangeDays <= 10 ? '변동 작음' : rangeDays <= 30 ? '변동 있음' : '변동 큼';
}

export type BacktestRow = {
  field: '게시일' | '접수 시작일' | '접수 마감일';
  title: string;
  year: number;
  predicted: { from: string; to: string; center: string | null };
  actual: string;
  errorDays: number; // actual - nearest edge (0 when inside the window)
  centerErrorDays: number | null;
};
export function backtestError(w: DateWindow, actual: string) {
  const a = +new Date(actual);
  const inside = a >= +new Date(w.from) && a <= +new Date(w.to);
  const nearest = a < +new Date(w.from) ? w.from : w.to;
  return {
    errorDays: inside ? 0 : Math.round((a - +new Date(nearest)) / DAY),
    centerErrorDays: w.center
      ? Math.round((a - +new Date(w.center)) / DAY)
      : null,
  };
}
export function summarizeBacktest(rows: BacktestRow[]) {
  const by = new Map<string, BacktestRow[]>();
  for (const r of rows) by.set(r.field, [...(by.get(r.field) || []), r]);
  return [...by].map(([field, list]) => {
    const abs = list
      .map((r) => Math.abs(r.centerErrorDays ?? r.errorDays))
      .sort((a, b) => a - b);
    return {
      field,
      count: list.length,
      withinWindow: list.filter((r) => r.errorDays === 0).length,
      medianAbsErrorDays: abs.length ? abs[Math.floor(abs.length / 2)] : null,
      maxAbsErrorDays: abs.length ? abs[abs.length - 1] : null,
    };
  });
}
