import {
  addMonths,
  articleBody,
  mechanicalArticleTitle,
  analyze,
  DAY,
  iso,
  normalizeUrl,
  parseNotices,
  safeUrl,
  sameEvent,
  todayKST,
  type Notice,
} from './campus';
import { mechanicalPublicUrl, schoolForUrl, type SchoolId } from './schools';
import { classifyNotice, displayTitle } from './classify';
export type Source = {
  id?: number;
  name: string;
  url: string;
  pages: number[];
  custom?: boolean;
};
export const defaults: Source[] = [
  {
    name: '전자공학부',
    url: 'https://see.knu.ac.kr/content/board/notice.html',
    pages: [
      1, 2, 3, 4, 5, 10, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 300,
    ],
  },
  {
    name: '경북대 공지',
    url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=1&menu_idx=67',
    pages: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30],
  },
  {
    name: '경북대 학사공지',
    url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/stdList.action?menu_idx=42',
    pages: [1, 2, 3, 4, 5, 10, 20, 30, 40, 60, 80, 100],
  },
  {
    name: '경북대 행사',
    url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=11&menu_idx=73',
    pages: [1, 2, 3, 4, 5, 8, 12, 16, 20],
  },
];
const pnuDefaults: Source[] = [
  {
    name: '부산대 공지',
    url: 'https://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN095',
    pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20],
  },
  {
    name: '부산대 기계공학부 · 학부',
    url: 'http://me.pusan.ac.kr/new/sub05/sub01_01.php',
    pages: [1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 60, 70, 80],
  },
  {
    name: '부산대 기계공학부 · 대학원',
    url: 'http://me.pusan.ac.kr/new/sub05/sub01_02.php',
    pages: [1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 60, 80],
  },
  {
    name: '부산대 기계공학부 · 장학',
    url: 'http://me.pusan.ac.kr/new/sub05/sub01_05.php',
    pages: [1, 2, 3, 4, 5, 8, 10, 12, 15, 20, 25],
  },
  {
    name: '부산대 기계공학부 · 홍보',
    url: 'http://me.pusan.ac.kr/new/sub05/sub01_03.php',
    pages: [1, 2],
  },
];
export function defaultsForSchool(school: SchoolId) {
  return school === 'knu' ? defaults : pnuDefaults;
}
export function supportedBoard(url: string, school?: SchoolId) {
  if (!safeUrl(url)) return false;
  if (school && schoolForUrl(url)?.id !== school) return false;
  const u = new URL(url);
  return (
    (mechanicalPublicUrl(u) && u.searchParams.get('page_mode') !== 'view') ||
    (u.hostname === 'www.pusan.ac.kr' &&
      u.pathname === '/kor/CMS/Board/Board.do' &&
      u.searchParams.get('mCode') === 'MN095' &&
      !u.searchParams.has('board_seq') &&
      (!u.searchParams.has('mode') || u.searchParams.get('mode') === 'list')) ||
    (u.hostname === 'see.knu.ac.kr' &&
      /\/content\/board\/[\w-]+\.html$/.test(u.pathname) &&
      !u.searchParams.has('fidx')) ||
    (u.hostname === 'www.knu.ac.kr' &&
      /\/wbbs\/wbbs\/bbs\/btin\/(?:list|stdList)\.action$/.test(u.pathname)) ||
    (u.hostname === 'swedu.knu.ac.kr' &&
      u.pathname === '/05_sub/01_sub.html' &&
      !u.searchParams.has('no') &&
      u.searchParams.get('bbs_cmd') !== 'view')
  );
}
export async function fetchHtml(value: string, signal?: AbortSignal) {
  let url = value;
  const school = schoolForUrl(value)?.id;
  const timeout = AbortSignal.timeout(6500),
    combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let redirect = 0; redirect <= 3; redirect++) {
    if (!school || schoolForUrl(url)?.id !== school)
      throw new Error('허용되지 않은 이동 주소');
    const response = await fetch(url, {
      signal: combined,
      redirect: 'manual',
      headers: {
        'User-Agent': 'CampusRadar/2.0 (university notice reader)',
        Accept: 'text/html',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location');
      await response.body?.cancel();
      if (!location) throw new Error('이동 주소 없음');
      url = new URL(location, url).toString();
      continue;
    }
    if (
      !response.ok ||
      !/text\/html/i.test(response.headers.get('content-type') || '')
    ) {
      await response.body?.cancel();
      throw new Error(`게시판 응답 ${response.status}`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('빈 응답');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.length;
        if (size > 8000000) throw new Error('응답 크기 초과');
        chunks.push(result.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const charset =
      response.headers.get('content-type')?.match(/charset=([^;\s]+)/i)?.[1] ||
      'utf-8';
    return { html: new TextDecoder(charset).decode(bytes), url };
  }
  throw new Error('반복된 페이지 이동');
}
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
) {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await run(items[index]);
      }
    }),
  );
  return results;
}
export async function collect(sources: Source[]) {
  const signal = AbortSignal.timeout(40000);
  const requests = Array.from(
    { length: Math.max(...sources.map((s) => s.pages.length)) },
    (_, index) =>
      sources
        .filter((s) => s.pages[index])
        .map((s) => ({ s, page: s.pages[index] })),
  ).flat();
  const readPage = async ({ s, page }: { s: Source; page: number }) => {
    const url = new URL(s.url);
    url.searchParams.set(
      url.hostname === 'www.knu.ac.kr' ? 'pageIndex' : 'page',
      String(page),
    );
    try {
      const response = await fetchHtml(url.toString(), signal);
      return {
        s,
        page,
        ok: true,
        ...parseNotices(response.html, s.name, response.url),
      };
    } catch {
      return {
        s,
        page,
        ok: false,
        notices: [] as Notice[],
        datedRows: 0,
        rangeDates: [] as string[],
      };
    }
  };
  const batches = await mapLimit(requests, 6, readPage);
  const today = todayKST(),
    first = `${Number(today.slice(0, 4)) - 2}-01-01`;
  // Densify pages around the same upcoming season in past years, rather than
  // inferring an annual pattern from a handful of widely separated pages.
  const windows = [1, 2].map((y) => ({
    start: addMonths(today, -12 * y),
    end: addMonths(today, 3 - 12 * y),
  }));
  windows.push({
    start: iso(new Date(+new Date(today) - 90 * DAY)),
    end: today,
  });
  const extras = sources.map((s) => {
    const sampled = batches
      .filter((b) => b.s === s && b.rangeDates.length)
      .sort((a, b) => a.page - b.page);
    const candidates = new Set<number>();
    for (let i = 0; i < sampled.length - 1; i++) {
      const a = sampled[i],
        b = sampled[i + 1],
        newest = [...a.rangeDates].sort().at(-1)!,
        oldest = [...b.rangeDates].sort()[0];
      if (!windows.some((w) => newest >= w.start && oldest <= w.end)) continue;
      for (let p = a.page + 1; p < b.page; p++)
        if (!s.pages.includes(p)) candidates.add(p);
    }
    return [...candidates]
      .slice(0, s.custom ? 12 : s.url.includes('see.') ? 90 : 40)
      .map((page) => ({ s, page }));
  });
  const extraRequests = Array.from(
    { length: Math.max(0, ...extras.map((x) => x.length)) },
    (_, i) => extras.flatMap((x) => (x[i] ? [x[i]] : [])),
  )
    .flat()
    .slice(0, 170);
  batches.push(...(await mapLimit(extraRequests, 6, readPage)));
  const notices = batches
    .flatMap((x) => x.notices)
    .filter((n) => n.date >= first && n.date <= today);
  const unique = [
    ...new Map(
      notices.map((n) => [
        n.url ? normalizeUrl(n.url) : `${n.title}|${n.date}`,
        n,
      ]),
    ).values(),
  ];
  const repeats = unique.filter((n) =>
    unique.some(
      (x) => x.date.slice(0, 4) !== n.date.slice(0, 4) && sameEvent(x, n),
    ),
  );
  const selected = [
    ...new Set([
      // Contest candidates need their body: recruitment wording and the
      // application period decide whether they are real contests.
      ...[...unique]
        .filter((n) => n.kind === '공모전·대회' || n.kind === '검토 필요')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 24),
      // Prioritize official article bodies supporting upcoming forecasts in every
      // school, so interest matching can use more than the listing's title.
      ...(() => {
        const urls = new Set(
          analyze(unique, today).predictions.flatMap((p) =>
            p.history.map((n) => n.url),
          ),
        );
        return unique.filter((n) => urls.has(n.url));
      })(),
      ...repeats,
      ...[...unique].sort((a, b) => b.date.localeCompare(a.date)),
    ]),
  ]
    .filter((n) => n.url)
    .slice(0, 48);
  let bodiesChecked = 0;
  await mapLimit(selected, 6, async (n) => {
    try {
      const { html } = await fetchHtml(n.url!, signal);
      n.content = articleBody(html);
      const title = mechanicalArticleTitle(html, n.url!);
      if (title && title.length >= 6) {
        n.title = title;
        n.display = displayTitle(title);
      }
      const c = classifyNotice(n.title, n.content);
      if (c) {
        n.kind = c.kind;
        n.reason = c.reason;
      }
      if (n.content) bodiesChecked++;
    } catch {
      /* Missing body is not positive duplicate evidence. */
    }
  });
  const statuses = sources.map((s) => {
    const own = batches.filter((b) => b.s === s),
      succeeded = own.filter((b) => b.ok).length,
      rows = own.reduce((n, b) => n + b.datedRows, 0);
    const dates = unique
      .filter((n) => n.source === s.name)
      .map((n) => n.date)
      .sort();
    return {
      id: s.id,
      name: s.name,
      url: s.url,
      custom: !!s.custom,
      status: !succeeded
        ? 'error'
        : !rows
          ? 'unreadable'
          : succeeded < own.length
            ? 'partial'
            : 'connected',
      pages: own.length,
      succeeded,
      count: dates.length,
      earliest: dates[0] || null,
      latest: dates.at(-1) || null,
    };
  });
  return { notices: unique, sources: statuses, bodiesChecked, sampled: true };
}
