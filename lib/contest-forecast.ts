import { addMonths, DAY, iso } from './campus';
import {
  applyStatus,
  normalizeOrganizer,
  openToUndergrads,
  seriesTitle,
  type ApplyStatus,
  type Contest,
} from './contests';
import {
  backtestError,
  dateWindow,
  variability,
  type BacktestRow,
  type DateWindow,
} from './forecast';

export type Evidence = {
  year: number;
  title: string;
  url: string;
  source: string;
  postedAt: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  official: boolean;
};
// One card in the 예상 일정 list. "official" cards show a confirmed schedule
// from this cycle's announcement; "forecast" cards show predicted windows.
export type ContestCard = {
  id: string;
  seriesKey: string;
  mode: 'official' | 'forecast';
  title: string;
  kind: '공모전·대회';
  organizer: string | null;
  eligibility: string | null;
  restriction: string | null;
  fields: string | null;
  status: ApplyStatus | '예상';
  // Confirmed values (official) or null.
  postedAt: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  url: string | null;
  applyUrl: string | null;
  sources: { name: string; url: string; official: boolean }[];
  // Forecast values.
  posted: DateWindow | null;
  start: DateWindow | null;
  end: DateWindow | null;
  endNote: string | null;
  notes: string[];
  variability: string | null;
  evidence: Evidence[];
  // Date used to sort and to place the card on the calendar.
  sortDate: string;
  // The forecast this official card replaced, if any.
  replacedForecast?: { start: DateWindow | null; end: DateWindow | null } | null;
};

const cycleYear = (c: Contest) =>
  Number((c.applyStart || c.postedAt || c.applyEnd || '').slice(0, 4)) || null;

const tokens = (s: string) => new Set(s.split(/\s+/).filter((x) => x.length > 1));
function similar(a: string, b: string) {
  if (a.replace(/\s/g, '') === b.replace(/\s/g, '')) return true;
  const x = tokens(a),
    y = tokens(b);
  const common = [...x].filter((t) => y.has(t)).length;
  return common >= 2 && (2 * common) / Math.max(1, x.size + y.size) >= 0.8;
}
function sameOrganizer(a: Contest, b: Contest) {
  const x = normalizeOrganizer(a.organizer),
    y = normalizeOrganizer(b.organizer);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}
// Groups the same contest across sources and years.
export function groupSeries(contests: Contest[]) {
  const groups: { title: string; items: Contest[] }[] = [];
  for (const c of [...contests].sort((a, b) =>
    (cycleYear(a) || 0) - (cycleYear(b) || 0) || a.id.localeCompare(b.id),
  )) {
    const t = seriesTitle(c.rawTitle);
    if (!t) continue;
    const g = groups.find(
      (g) => similar(g.title, t) && g.items.every((x) => sameOrganizer(x, c)),
    );
    if (g) g.items.push(c);
    else groups.push({ title: t, items: [c] });
  }
  return groups;
}

// Within one cycle, the organizer's latest official announcement wins; a
// listing site only fills fields the official notice lacks. Announcements
// for different editions, targets or schedules stay separate.
export function mergeCycle(items: Contest[]) {
  const sorted = [...items].sort(
    (a, b) =>
      Number(b.official) - Number(a.official) ||
      (b.postedAt || '').localeCompare(a.postedAt || '') ||
      a.id.localeCompare(b.id),
  );
  const clusters: Contest[][] = [];
  for (const c of sorted) {
    const cluster = clusters.find((k) =>
      k.every(
        (x) =>
          (!x.edition || !c.edition || x.edition === c.edition) &&
          (x.restriction || '') === (c.restriction || '') &&
          // Same deadline, or one side has none, or the official one moved it.
          (!x.applyEnd ||
            !c.applyEnd ||
            x.applyEnd === c.applyEnd ||
            x.official !== c.official),
      ),
    );
    if (cluster) cluster.push(c);
    else clusters.push([c]);
  }
  return clusters.map((k) => {
    const lead = k[0];
    const pick = <K extends keyof Contest>(key: K) =>
      (k.find((x) => x[key] !== null && x[key] !== undefined && x[key] !== '')?.[
        key
      ] ?? null) as Contest[K] | null;
    // Dates come as a pair from one announcement, preferring the official one.
    const dated = k.find((x) => x.applyEnd || x.applyStart) || lead;
    return {
      lead,
      items: k,
      organizer: pick('organizer'),
      eligibility: pick('eligibility'),
      restriction: pick('restriction'),
      fields: pick('fields'),
      postedAt: pick('postedAt'),
      applyStart: dated.applyStart,
      applyEnd: dated.applyEnd,
      applyUrl: pick('applyUrl'),
      closedByTitle: k.every((x) => x.closedByTitle),
    };
  });
}

function evidenceOf(items: Contest[]): Evidence[] {
  const byYear = new Map<number, Contest[]>();
  for (const c of items) {
    const y = cycleYear(c);
    if (y) byYear.set(y, [...(byYear.get(y) || []), c]);
  }
  return [...byYear]
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]) => {
      const m = mergeCycle(list)[0];
      return {
        year,
        title: m.lead.title,
        url: m.lead.url,
        source: m.lead.sourceName,
        postedAt: m.postedAt,
        applyStart: m.applyStart,
        applyEnd: m.applyEnd,
        official: m.lead.official,
      };
    });
}

function forecastFrom(
  evidence: Evidence[],
  targetYear: number,
): Pick<ContestCard, 'posted' | 'start' | 'end' | 'endNote'> & {
  rangeDays: number;
} {
  const pick = (f: 'postedAt' | 'applyStart' | 'applyEnd') =>
    evidence.map((e) => e[f]).filter((x): x is string => !!x);
  const posted = dateWindow(pick('postedAt'), targetYear, '게시');
  const start = dateWindow(pick('applyStart'), targetYear, '접수 시작');
  let end = dateWindow(pick('applyEnd'), targetYear, '접수 마감');
  // Deadlines that fall before the start in calendar terms belong to next year.
  if (end && start && end.from < start.from) {
    end = dateWindow(pick('applyEnd'), targetYear + 1, '접수 마감');
  }
  const rangeDays = Math.max(
    posted?.rangeDays || 0,
    start?.rangeDays || 0,
    end?.rangeDays || 0,
  );
  return {
    posted,
    start,
    end,
    endNote: end
      ? null
      : start || posted
        ? '마감일 예측 근거 부족'
        : null,
    rangeDays,
  };
}

export type ContestAnalysis = {
  cards: ContestCard[];
  backtest: BacktestRow[];
  stats: {
    series: number;
    official: number;
    forecast: number;
    excludedIrregular: number;
    insufficient: number;
  };
};

export function analyzeContests(
  contests: Contest[],
  today: string,
): ContestAnalysis {
  const year = Number(today.slice(0, 4)),
    horizonEnd = addMonths(today, 3);
  const cards: ContestCard[] = [],
    backtest: BacktestRow[] = [];
  let excludedIrregular = 0,
    insufficient = 0;
  const usable = contests.filter(
    (c) => c.kind === '공모전·대회' && !c.test && openToUndergrads(c.eligibility),
  );
  const groups = groupSeries(usable);
  for (const g of groups) {
    const evidence = evidenceOf(g.items);
    const recentCut = iso(new Date(+new Date(today) - 75 * DAY));
    // Current announcements: still open, upcoming, or posted recently.
    const current = mergeCycle(
      g.items.filter(
        (c) =>
          (c.applyEnd && c.applyEnd >= today) ||
          (!c.applyEnd && c.applyStart && c.applyStart >= recentCut) ||
          (!c.applyEnd && !c.applyStart && c.postedAt && c.postedAt >= recentCut),
      ),
    );
    const past = evidence.filter(
      (e) => !current.some((m) => cycleYear(m.lead) === e.year && (m.applyEnd || '') >= today),
    );
    // A series that runs more than one edition a year (e.g. 제5회 in
    // November, 제6회 in May) cannot be forecast one cycle per year.
    const editions = new Map<number, Set<string>>();
    for (const c of g.items) {
      const y = cycleYear(c);
      if (y && c.edition?.startsWith('제'))
        editions.set(y, (editions.get(y) || new Set()).add(c.edition));
    }
    const severalPerYear = [...editions.values()].some((e) => e.size > 1);
    // Backtest: predict the latest past cycle from the ones before it.
    if (past.length >= 3 && !severalPerYear) {
      const last = past[past.length - 1],
        prior = past.slice(0, -1);
      const f = forecastFrom(prior, last.year);
      for (const [field, w, actual] of [
        ['게시일', f.posted, last.postedAt],
        ['접수 시작일', f.start, last.applyStart],
        ['접수 마감일', f.end, last.applyEnd],
      ] as const)
        if (w && actual)
          backtest.push({
            field,
            title: last.title,
            year: last.year,
            predicted: { from: w.from, to: w.to, center: w.center },
            actual,
            ...backtestError(w, actual),
          });
    }
    // Saved contests and alerts follow the series, whichever source posts it.
    const key = g.title.replace(/\s/g, '');
    const base = (m: ReturnType<typeof mergeCycle>[number]) => ({
      seriesKey: key,
      kind: '공모전·대회' as const,
      title: m.lead.title,
      organizer: m.organizer,
      eligibility: m.eligibility,
      restriction: m.restriction,
      fields: m.fields,
    });
    for (const m of current) {
      const status = applyStatus({ ...m }, today);
      if (status === '마감') continue;
      // Did we have a forecast for this cycle? Show what changed.
      const y = cycleYear(m.lead) || year;
      const prior = past.filter((e) => e.year < y);
      const replaced = prior.length >= 2 ? forecastFrom(prior, y) : null;
      cards.push({
        id: 'official:' + m.lead.id,
        mode: 'official',
        ...base(m),
        status,
        postedAt: m.postedAt,
        applyStart: m.applyStart,
        applyEnd: m.applyEnd,
        url: m.lead.url,
        applyUrl: m.applyUrl,
        sources: m.items.map((x) => ({
          name: x.sourceName,
          url: x.url,
          official: x.official,
        })),
        posted: null,
        start: null,
        end: null,
        endNote: m.applyEnd ? null : '마감일 미확인',
        notes: [],
        variability: null,
        evidence: prior,
        sortDate: m.applyEnd || m.applyStart || m.postedAt || today,
        replacedForecast: replaced
          ? { start: replaced.start, end: replaced.end }
          : null,
      });
    }
    if (current.length) continue;
    if (severalPerYear) {
      excludedIrregular++;
      continue;
    }
    if (past.length < 2) {
      insufficient++;
      continue;
    }
    const lastYear = past[past.length - 1].year;
    let emitted = false;
    for (const targetYear of [year, year + 1]) {
      if (targetYear <= lastYear) continue;
      const f = forecastFrom(past, targetYear);
      const anchor = f.start || f.posted || f.end;
      if (!anchor) continue;
      if (f.rangeDays > 60) {
        excludedIrregular++;
        emitted = true;
        break;
      }
      // Show only cycles whose window touches the next three months.
      if (anchor.to < today || anchor.from > horizonEnd) continue;
      const notes: string[] = [];
      const completed = targetYear - 1;
      if (!past.some((e) => e.year === completed))
        notes.push(`${completed}년 기록이 없어요. 중단되었거나 수집되지 않았을 수 있어요.`);
      if (f.rangeDays > 30)
        notes.push(`연도별 날짜 차이가 최대 ${f.rangeDays}일로 커요.`);
      const lead = past[past.length - 1];
      const leadContest = g.items.find((c) => c.url === lead.url) || g.items[0];
      cards.push({
        id: `forecast:${key}:${targetYear}`,
        mode: 'forecast',
        seriesKey: key,
        kind: '공모전·대회',
        title: lead.title,
        organizer: leadContest.organizer,
        eligibility: leadContest.eligibility,
        restriction: leadContest.restriction,
        fields: leadContest.fields,
        status: '예상',
        postedAt: null,
        applyStart: null,
        applyEnd: null,
        url: lead.url,
        applyUrl: null,
        sources: [],
        posted: f.posted,
        start: f.start,
        end: f.end,
        endNote: f.endNote,
        notes,
        variability: variability(f.rangeDays),
        evidence: past,
        sortDate: anchor.center || anchor.from,
      });
      emitted = true;
      break;
    }
    if (!emitted) insufficient++;
  }
  const order = (c: ContestCard) =>
    c.status === '접수 중' ? 0 : c.status === '접수 예정' ? 1 : c.status === '예상' ? 2 : 3;
  cards.sort(
    (a, b) =>
      order(a) - order(b) ||
      a.sortDate.localeCompare(b.sortDate) ||
      a.title.localeCompare(b.title),
  );
  return {
    cards,
    backtest,
    stats: {
      series: groups.length,
      official: cards.filter((c) => c.mode === 'official').length,
      forecast: cards.filter((c) => c.mode === 'forecast').length,
      excludedIrregular,
      insufficient,
    },
  };
}
