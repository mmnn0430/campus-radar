import {
  mechanicalBoardDb,
  mechanicalPublicUrl,
  schoolForUrl,
} from './schools';
import {
  classify,
  classifyNotice,
  displayTitle,
  oneOff,
  titleStatus,
  type Kind,
} from './classify';
import { dateWindow, variability, type DateWindow } from './forecast';
export { classify, type Kind };
export type Notice = {
  // Original title as posted. Display uses `display`.
  title: string;
  display?: string;
  content: string;
  date: string;
  source: string;
  url: string | null;
  kind: Kind;
  reason?: string;
  status?: '마감' | null;
  // Set when an administrator corrected the classification.
  overridden?: boolean;
};
export type Prediction = {
  id: string;
  title: string;
  kind: Kind;
  source: string;
  predicted: string;
  spread: number;
  history: Notice[];
  stability: string;
  window?: DateWindow;
  notes?: string[];
};
// Kinds whose posting dates are forecast from school boards. Contests use the
// contest forecaster (with application periods); the rest recruit nobody or
// are one-off.
export const BOARD_FORECAST_KINDS: Kind[] = ['장학금', '교내 프로그램', '교내 선발'];
export const DAY = 86400000;
export const iso = (date: Date) => date.toISOString().slice(0, 10);
export const todayKST = (now = new Date()) => iso(new Date(+now + 9 * 3600000));
export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(+new Date(value)) &&
    iso(new Date(value)) === value
  );
}
export function addMonths(value: string, count: number) {
  const d = new Date(value),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + count);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
}
export function entities(value: string) {
  return value.replace(
    /&(?:#(x[\da-f]+|\d+)|([a-z]+));/gi,
    (match, code, name) => {
      if (code) {
        const n =
          code[0].toLowerCase() === 'x'
            ? parseInt(code.slice(1), 16)
            : Number(code);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
      }
      return (
        (
          {
            amp: '&',
            lt: '<',
            gt: '>',
            quot: '"',
            apos: "'",
            nbsp: ' ',
          } as Record<string, string>
        )[name.toLowerCase()] ?? match
      );
    },
  );
}
// Attribute values may contain '>' (the university's generated href does).
const TAG = /<\/?[a-z][\w:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
export const plain = (html: string) =>
  entities(
    html
      .replace(
        /<!--[^]*?-->|<script\b[^]*?<\/script>|<style\b[^]*?<\/style>/gi,
        '',
      )
      .replace(TAG, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
export function attr(tag: string, name: string) {
  return entities(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
      .exec(tag)
      ?.slice(1)
      .find((x) => x !== undefined) || '',
  );
}
export function safeUrl(value: string) {
  return !!schoolForUrl(value);
}
export function normalizeUrl(value: string) {
  const u = new URL(value);
  if (mechanicalPublicUrl(u)) {
    u.hostname = 'me.pusan.ac.kr';
    u.protocol = 'http:';
    if (u.searchParams.get('page_mode') !== 'view') {
      u.searchParams.delete('db');
      u.searchParams.delete('page_mode');
    } else {
      // The main page and each tab can link to the same db/seq pair.
      u.pathname = Object.keys(mechanicalBoardDb).find(
        (path) => mechanicalBoardDb[path] === u.searchParams.get('db'),
      )!;
    }
  }
  u.hash = '';
  for (const key of [
    'page',
    'pageIndex',
    'utm_source',
    'utm_medium',
    'utm_campaign',
  ])
    u.searchParams.delete(key);
  u.searchParams.sort();
  return u.toString();
}
export function detailLink(tag: string, pageUrl: string): string | null {
  const call = entities(tag).match(/doRead\(([^)]+)\)/i);
  const args = call
    ? [...call[1].matchAll(/['"]([\w-]+)['"]/g)].map((x) => x[1])
    : [];
  const base = new URL(pageUrl);
  if (mechanicalPublicUrl(base)) {
    const seq = attr(tag, 'href').match(
      /^javascript:\s*goDetail\(\s*['"]?(\d+)['"]?\s*\)\s*;?$/i,
    )?.[1];
    if (seq) {
      const url = new URL(base.pathname, base);
      url.search = new URLSearchParams({
        db: mechanicalBoardDb[base.pathname],
        seq,
        page_mode: 'view',
      }).toString();
      return normalizeUrl(url.toString());
    }
  }
  if (base.pathname.includes('stdList.action') && args.length === 3) {
    const u = new URL('stdViewBtin.action', base);
    u.search = new URLSearchParams({
      bbs_cde: args[0],
      note_div: args[1],
      bltn_no: args[2],
      menu_idx: base.searchParams.get('menu_idx') || '42',
    }).toString();
    return u.toString();
  }
  if (base.pathname.includes('/wbbs/') && args.length === 4) {
    const u = new URL('viewBtin.action', base);
    u.search = new URLSearchParams({
      'btin.doc_no': args[0],
      'btin.appl_no': args[1],
      'btin.bbs_cde': args[2],
      'btin.note_div': args[3],
      menu_idx: base.searchParams.get('menu_idx') || '',
    }).toString();
    return u.toString();
  }
  const href = attr(tag, 'href');
  if (!href || /^(?:javascript:|#)/i.test(href)) return null;
  try {
    const url = new URL(href, base).toString();
    return safeUrl(url) &&
      schoolForUrl(url)?.id === schoolForUrl(pageUrl)?.id &&
      url !== pageUrl
      ? url
      : null;
  } catch {
    return null;
  }
}
export function parseNotices(html: string, source: string, pageUrl: string) {
  html = html.replace(/<!--[^]*?-->/g, '');
  const mechanical = mechanicalPublicUrl(new URL(pageUrl));
  const notices: Notice[] = [],
    rangeDates: string[] = [];
  let datedRows = 0;
  for (const row of html.match(/<tr\b[^]*?<\/tr>/gi) || []) {
    const cells = [
      ...row.matchAll(/<td\b(?:"[^"]*"|'[^']*'|[^'">])*?>([^]*?)<\/td>/gi),
    ];
    const dateCell =
      cells.find((x) => /\bclass=["'][^"']*\bdate\b/.test(x[0])) ||
      cells.find((x) => /^20\d{2}[./-]\d{1,2}[./-]\d{1,2}$/.test(plain(x[1])));
    const parts =
      dateCell &&
      plain(dateCell[1]).match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
    if (!parts) continue;
    const date = `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`;
    if (!validDate(date)) continue;
    datedRows++;
    if (!/class=["'][^"']*\b(?:notice|isnotice)\b/.test(row))
      rangeDates.push(date);
    const cell = cells.find((x) =>
      /class=["'][^"']*\b(?:subject|left|title)\b/.test(x[0]),
    );
    const anchors = [
      ...(cell?.[1] || row).matchAll(
        /(<a\b(?:"[^"]*"|'[^']*'|[^'">])*?>)([^]*?)<\/a>/gi,
      ),
    ];
    const candidates = anchors
      .map((x) => ({
        title: plain(
          (mechanical
            ? x[2]
                .split(/<span\b[^>]*class=["']mobile-info["']/i)[0]
                .replace(
                  /<span\b[^>]*class=["']type["'][^>]*>\s*<span\b[^>]*>[^]*?<\/span>\s*<\/span>/gi,
                  ' ',
                )
            : x[2]
          ).replace(
            /<span\b[^>]*>\s*(?:학적|장학|취업|일반|공지|수업|학생|기타|행사)\s*<\/span>/gi,
            ' ',
          ),
        ),
        url: detailLink(x[1], pageUrl),
      }))
      .filter(
        (x) =>
          x.title.length >= 6 &&
          !/^(첨부파일|다운로드|새창|목록)$/.test(x.title),
      );
    const best = candidates.sort((a, b) => b.title.length - a.title.length)[0];
    // PNU sometimes shortens link text, but includes the full title in the
    // adjacent attachment icon. Use it only when its prefix agrees.
    if (
      best &&
      new URL(pageUrl).hostname === 'www.pusan.ac.kr' &&
      /(?:\.{3}|…)\s*$/.test(best.title)
    ) {
      const prefix = best.title.replace(/(?:\.{3}|…)\s*$/, '').trim();
      for (const tag of row.match(/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi) ||
        []) {
        const full = attr(tag, 'alt').match(/^'([^]*)'의 첨부파일$/)?.[1];
        if (full && full.startsWith(prefix)) {
          best.title = full;
          break;
        }
      }
    }
    const c = best && classifyNotice(best.title);
    if (best && c && !/onclick=|btin\.|doRead\(/i.test(best.title))
      notices.push({
        ...best,
        title: best.title.slice(0, 300),
        display: displayTitle(best.title.slice(0, 300)),
        kind: c.kind,
        reason: c.reason,
        status: titleStatus(best.title),
        date,
        content: '',
        source,
      });
  }
  return { notices, datedRows, rangeDates };
}
// Only recognized article containers count as body evidence; navigation never does.
export function mechanicalArticleTitle(html: string, url: string) {
  if (!mechanicalPublicUrl(new URL(url))) return null;
  const title = html
    .replace(/<!--[^]*?-->/g, '')
    .match(
      /<div\b[^>]*class=["']board-view["'][^>]*>\s*<dl>\s*<dt>제목<\/dt>\s*<dd>([^]*?)<\/dd>/i,
    )?.[1];
  return title ? plain(title).slice(0, 300) : null;
}
export function articleBody(html: string) {
  html = html.replace(/<!--[^]*?-->/g, '');
  const tags = [...html.matchAll(new RegExp(TAG.source, 'gi'))];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (
      !/^(board_cont|board_view_content|view_cont|viewCon|board-contents(?: clear)?|board-view-contents|bbs_content|contentview)$/.test(
        attr(tag[0], 'class'),
      ) &&
      !(
        attr(tag[0], 'class') === 'cons' && html.includes('board-wrap detail')
      ) &&
      !/^(board_content)$/.test(attr(tag[0], 'id'))
    )
      continue;
    const name = tag[0].match(/^<(\w+)/)?.[1];
    if (!name) continue;
    let depth = 1;
    for (let j = i + 1; j < tags.length; j++) {
      if (new RegExp(`^<${name}\\b`, 'i').test(tags[j][0])) depth++;
      if (new RegExp(`^</${name}\\b`, 'i').test(tags[j][0])) depth--;
      if (!depth)
        return plain(
          html.slice(tag.index! + tag[0].length, tags[j].index),
        ).slice(0, 12000);
    }
  }
  return '';
}
export const forecastTitle = (s: string) =>
  s
    .replace(/20\d{2}\s*(?:학년도|년도|년)?/g, '')
    .replace(/\[\s*[~∼]?\s*\d{1,2}[./]\d{1,2}[^\]]*\]/g, '')
    .replace(/[:：]?\s*\d{1,2}[./]\s*\d{1,2}[\s\S]*?(?:까지|마감)/g, '')
    .replace(/\]\s*\.(?=[12]학기)/g, '] ')
    .replace(/\s+/g, ' ')
    .trim();
const normalized = (s: string) =>
  forecastTitle(s)
    .toLowerCase()
    .replace(/제\s*\d+\s*회/g, ' ')
    .replace(
      /신청|모집|선발|운영|개최|시행|접수|안내|공고|알림|홍보|참여|재공고|추가|수정/g,
      ' ',
    )
    .replace(/[^가-힣a-z0-9]+/g, ' ')
    .trim();
const tokens = (s: string) =>
  new Set(
    normalized(s)
      .split(/\s+/)
      .filter((x) => x.length > 1 && !/^(학생|대상|관련|프로그램)$/.test(x)),
  );
function overlap(a: Set<string>, b: Set<string>) {
  return [...a].filter((x) => b.has(x)).length;
}
function season(s: string) {
  return (s.match(/(?:[12]\s*학기|상반기|하반기|[1234]\s*차|동계|하계)/g) || [])
    .map((x) => x.replace(/\s/g, ''))
    .sort()
    .join('|');
}
export function sameEvent(a: Notice, b: Notice) {
  if (a.kind !== b.kind || season(a.title) !== season(b.title)) return false;
  const keyA = normalized(a.title).replace(/\s/g, ''),
    keyB = normalized(b.title).replace(/\s/g, '');
  if (keyA.length >= 6 && keyA === keyB) return true;
  const x = tokens(a.title),
    y = tokens(b.title),
    common = overlap(x, y),
    score = (2 * common) / Math.max(1, x.size + y.size);
  if (common >= 3 && score >= 0.84) return true;
  if (
    common < 2 ||
    score < 0.65 ||
    a.content.length < 160 ||
    b.content.length < 160
  )
    return false;
  const ax = tokens(a.content),
    bx = tokens(b.content);
  return (2 * overlap(ax, bx)) / Math.max(1, ax.size + bx.size) >= 0.88;
}
function annualHistory(group: Notice[]) {
  const byYear = new Map<string, Notice>();
  // First publication per year, not repeated reminders, is the expected event.
  for (const n of [...group].sort((a, b) => a.date.localeCompare(b.date)))
    if (!byYear.has(n.date.slice(0, 4))) byYear.set(n.date.slice(0, 4), n);
  return [...byYear.values()];
}
// Posting-date window for a target year. Two records give the observed
// period; three or more give a recency-weighted estimate. No default ±3 days.
function estimate(history: Notice[], year: number) {
  const w = dateWindow(
    history.map((n) => n.date),
    year,
    '게시',
  )!;
  return {
    predicted: w.center || w.from,
    spread: Math.round(
      (+new Date(w.to) - +new Date(w.from)) / DAY / 2,
    ),
    window: w,
  };
}
export function analyze(input: Notice[], today = todayKST()) {
  const year = Number(today.slice(0, 4)),
    end = addMonths(today, 3);
  const recent = input.filter(
    (n) =>
      validDate(n.date) && n.date >= `${year - 2}-01-01` && n.date <= today,
  );
  const unique: Notice[] = [];
  let duplicateCount = 0;
  for (const n of recent) {
    if (
      unique.some(
        (x) =>
          (x.url && n.url === x.url) || (x.date === n.date && sameEvent(x, n)),
      )
    )
      duplicateCount++;
    else unique.push(n);
  }
  const groups: Notice[][] = [];
  for (const n of [...unique].sort((a, b) => a.date.localeCompare(b.date))) {
    // A conservative, all-members match avoids transitive merging of unrelated events.
    const g = groups.find((g) => g.every((x) => sameEvent(x, n)));
    g ? g.push(n) : groups.push([n]);
  }
  const predictions: Prediction[] = [],
    comparisons: {
      title: string;
      expected: string;
      actual: string;
      errorDays: number;
      url: string | null;
      source: string;
    }[] = [];
  let suppressedPosted = 0,
    insufficient = 0;
  for (const group of groups) {
    const history = annualHistory(group),
      newest = history.at(-1)!;
    if (
      !BOARD_FORECAST_KINDS.includes(newest.kind) ||
      oneOff(newest.title) ||
      /상시|수시\s*모집|(?:선발|심사|선정|합격|평가)\s*결과|합격자|선정자/.test(
        newest.title,
      )
    )
      continue;
    const prior = history.filter((n) => Number(n.date.slice(0, 4)) < year),
      current = history.find((n) => n.date.startsWith(String(year)));
    if (prior.length >= 2 && current) {
      const e = estimate(prior, year);
      if (e.window.rangeDays <= 60)
        comparisons.push({
          title: current.title,
          expected: e.predicted,
          actual: current.date,
          errorDays: Math.round(
            (+new Date(current.date) - +new Date(e.predicted)) / DAY,
          ),
          url: current.url,
          source: current.source,
        });
    }
    if (current && prior.length >= 1) suppressedPosted++;
    let emitted = false;
    for (const targetYear of [...new Set([year, Number(end.slice(0, 4))])]) {
      const evidence = history.filter(
        (n) => Number(n.date.slice(0, 4)) < targetYear,
      );
      if (
        evidence.length < 2 ||
        history.some((n) => Number(n.date.slice(0, 4)) === targetYear)
      )
        continue;
      const e = estimate(evidence, targetYear);
      // Irregular timing is not a pattern: leave it out instead of guessing.
      if (e.window.rangeDays > 60 || e.window.to < today || e.window.from > end)
        continue;
      const notes: string[] = [];
      if (!history.some((n) => Number(n.date.slice(0, 4)) === targetYear - 1))
        notes.push(
          `${targetYear - 1}년 기록이 없어요. 중단되었거나 수집되지 않았을 수 있어요.`,
        );
      if (e.window.rangeDays > 30)
        notes.push(`연도별 게시일 차이가 최대 ${e.window.rangeDays}일로 커요.`);
      predictions.push({
        id: `${newest.source}:${normalized(newest.title)}:${targetYear}`,
        title: displayTitle(newest.title),
        kind: newest.kind,
        source: newest.source,
        ...e,
        notes,
        // Only confirmed article bodies, bounded for a lightweight keyword index.
        history: [...evidence]
          .reverse()
          .map((n) => ({ ...n, content: n.content.slice(0, 12000) })),
        stability:
          e.window.records === 2
            ? '기록 2회'
            : variability(e.window.rangeDays),
      });
      emitted = true;
    }
    if (!emitted && prior.length < 2 && !current) insufficient++;
  }
  return {
    predictions: predictions.sort(
      (a, b) =>
        a.predicted.localeCompare(b.predicted) ||
        a.title.localeCompare(b.title),
    ),
    comparisons: comparisons.sort((a, b) => b.actual.localeCompare(a.actual)),
    latest: unique
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 100)
      .map((n) => ({ ...n, content: '' })),
    collected: unique.length,
    analysisYears: { start: year - 2, end: year },
    horizon: { start: today, end },
    dedup: { suppressedPosted, duplicateCount, insufficient },
  };
}
