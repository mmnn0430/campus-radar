import { entities, plain, iso, DAY, validDate } from './campus';
import { classifyNotice, displayTitle, type Kind } from './classify';

// A contest announcement from any source. Unknown values stay null and are
// shown as "미확인"; nothing is guessed.
export type Contest = {
  id: string; // `${source}:${externalId}`
  source: 'wevity' | 'manual' | 'board';
  sourceName: string;
  externalId: string;
  rawTitle: string;
  title: string;
  seriesKey: string;
  edition: string | null;
  organizer: string | null;
  eligibility: string | null;
  restriction: string | null;
  fields: string | null;
  postedAt: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  url: string;
  applyUrl: string | null;
  official: boolean;
  kind: Kind;
  reason: string;
  closedByTitle?: boolean;
  test?: boolean;
};
export type ApplyStatus = '접수 예정' | '접수 중' | '마감' | '일정 미확인';

export function applyStatus(
  c: Pick<Contest, 'applyStart' | 'applyEnd' | 'closedByTitle'>,
  today: string,
): ApplyStatus {
  if (c.closedByTitle) return '마감';
  if (c.applyEnd && c.applyEnd < today) return '마감';
  if (c.applyStart && c.applyStart > today) return '접수 예정';
  if (c.applyEnd || c.applyStart) return '접수 중';
  return '일정 미확인';
}

const ORG_NOISE = /\(\s*(?:주|사|재|사단법인|재단법인)\s*\)|주식회사|사단법인|재단법인|[\s·,./()]/g;
export const normalizeOrganizer = (s: string | null) =>
  (s || '').normalize('NFKC').toLowerCase().replace(ORG_NOISE, '');

// The series key identifies the same contest across years: years, 회차 and
// generic words are removed, but parts that change who may apply or the
// cycle (상반기, 1차, 대학생부 ...) remain.
export function seriesTitle(title: string) {
  return displayTitle(title)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/제\s*\d+\s*회|\d+\s*(?:회|기|th|st|nd|rd)(?![가-힣])/g, ' ')
    .replace(/\[[^\]]*(?:안내|대회|공지|공모|모집|홍보|행사)[^\]]*\]/g, ' ')
    .replace(/\((?:접수\s*)?(?:연장|재공고|수정|추가)[^)]*\)/g, ' ')
    .replace(
      /참가\s*(?:팀|자)?\s*모집|모집\s*공고|모집|안내|공고|알림|홍보|개최|접수|참가|신청|연장|재공고|진행/g,
      ' ',
    )
    .replace(/[^가-힣a-z0-9]+/g, ' ')
    .trim();
}
export function seriesKey(title: string, organizer: string | null) {
  return seriesTitle(title).replace(/\s+/g, '') + '|' + normalizeOrganizer(organizer);
}
export function editionOf(title: string) {
  return (
    title.match(/제\s*(\d+)\s*회/)?.[0].replace(/\s/g, '') ||
    title.match(/(?<!\d)(20\d{2})(?!\d)/)?.[1] ||
    null
  );
}

// Restrictions a KNU student must check before applying.
export function restrictionOf(text: string) {
  const s = text.normalize('NFKC');
  const parts: string[] = [];
  const major = s.match(
    /([가-힣A-Za-z·]{2,20}(?:학과|학부|전공|계열))\s*(?:재학생|학생|소속|대상|전공자|만)/,
  );
  if (major) parts.push(major[1] + ' 대상');
  const school = s.match(
    /([가-힣]{2,10}대학교?)\s*(?:재학생|학생|소속)\s*(?:만|대상|에\s*한함)/,
  );
  if (school) parts.push(school[1] + ' 재학생 한정');
  if (/본교\s*(?:재학생|학생)\s*(?:만|대상|에\s*한함)/.test(s))
    parts.push('본교 재학생 한정');
  if (/대학원생\s*(?:만|대상|에\s*한함)/.test(s)) parts.push('대학원생 대상');
  if (/(?:고등학생|중학생|청소년)\s*(?:만|대상)/.test(s) && !/대학/.test(s))
    parts.push('청소년 대상');
  return parts.length ? [...new Set(parts)].join(' · ') : null;
}
// Contests open to a KNU undergraduate (or unknown, which stays visible).
export function openToUndergrads(eligibility: string | null) {
  if (!eligibility) return true;
  return /대학생|대학\(원\)생|대학원생|일반인|제한\s*없음|누구나|전국민|국민|성인|청년|전체|기타/.test(
    eligibility,
  );
}

const field = (html: string, label: string) => {
  const m = html.match(
    new RegExp(
      `<span class="tit">\\s*${label}\\s*</span>([^]*?)</li>`,
      'i',
    ),
  );
  if (!m) return null;
  const value = plain(m[1]).replace(/D[-+]\d+.*$/, '').trim();
  return value || null;
};
const dateRange = (value: string | null) => {
  const m = value?.match(
    /(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\s*~\s*(20\d{2})[-./](\d{1,2})[-./](\d{1,2})/,
  );
  if (!m) return { start: null, end: null };
  const d = (y: string, mo: string, da: string) => {
    const v = `${y}-${mo.padStart(2, '0')}-${da.padStart(2, '0')}`;
    return validDate(v) ? v : null;
  };
  return { start: d(m[1], m[2], m[3]), end: d(m[4], m[5], m[6]) };
};

export const WEVITY = 'https://www.wevity.com/';
export const wevityUrl = (ix: string) =>
  `${WEVITY}?c=find&s=1&gub=1&gbn=view&ix=${ix}`;

export type WevityListItem = {
  ix: string;
  title: string;
  organizer: string | null;
  fields: string | null;
  statusText: string;
  dday: number | null; // D-13 → 13, D+5 → -5
};
export function parseWevityList(html: string): WevityListItem[] {
  html = html.replace(/<!--[^]*?-->/g, '');
  const list = html.match(/<ul class="list">([^]*?)<\/ul>/i)?.[1] || '';
  const items: WevityListItem[] = [];
  for (const li of list.match(/<li\b[^>]*>[^]*?<\/li>/gi) || []) {
    if (/class="top"/.test(li)) continue;
    const a = li.match(/<a\b[^>]*href="([^"]*ix=(\d+)[^"]*)"[^>]*>([^]*?)<\/a>/i);
    if (!a) continue;
    const title = plain(a[3].replace(/<span class="stat[^"]*">[^]*?<\/span>/gi, ''));
    const organ = li.match(/<div class="organ">([^]*?)<\/div>/i)?.[1];
    const day = plain(li.match(/<div class="day">([^]*?)<\/div>/i)?.[1] || '');
    const dd = day.match(/D\s*([-+])\s*(\d+)/);
    items.push({
      ix: a[2],
      title,
      organizer: organ ? plain(organ) || null : null,
      fields:
        plain(li.match(/<div class="sub-tit">([^]*?)<\/div>/i)?.[1] || '').replace(
          /^분야\s*:\s*/,
          '',
        ) || null,
      statusText: day.replace(/D\s*[-+]\s*\d+/, '').trim(),
      dday: dd ? (dd[1] === '-' ? 1 : -1) * Number(dd[2]) : null,
    });
  }
  return items;
}
export type WevityDetail = {
  title: string | null;
  organizer: string | null;
  eligibility: string | null;
  fields: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  homepage: string | null;
};
export function parseWevityDetail(html: string): WevityDetail {
  html = html.replace(/<!--[^]*?-->/g, '');
  const title = html.match(/<h6 class="tit">([^]*?)<\/h6>/i)?.[1];
  const range = dateRange(
    field(html, '접수기간') ||
      entities(html.match(/name="during" value="([^"]*)"/)?.[1] || ''),
  );
  const homepage =
    entities(html.match(/name="homepage" value="([^"]*)"/)?.[1] || '') ||
    html.match(/<span class="tit">\s*홈페이지\s*<\/span>[^]*?<a href="([^"]+)"/i)?.[1] ||
    null;
  return {
    title: title ? plain(title) : null,
    organizer: field(html, '주최/주관'),
    eligibility: field(html, '응모대상'),
    fields: field(html, '분야'),
    applyStart: range.start,
    applyEnd: range.end,
    homepage: homepage && /^https?:\/\//.test(homepage) ? homepage : null,
  };
}

// Wevity's 공모전 section also lists mentoring and supporters programs. Only
// titles that recruit contest entries are kept.
export function wevityContest(
  item: WevityListItem,
  today: string,
  detail?: WevityDetail | null,
): Contest | null {
  const title = detail?.title || item.title;
  const c = classifyNotice(title);
  // Wevity's own section is "공모전", so an unclear contest word still counts.
  const kind: Kind | null =
    c?.kind === '공모전·대회' || c?.kind === '검토 필요'
      ? '공모전·대회'
      : (!c && /공모|콘테스트|대회|챌린지|어워드|어워즈|award|상\s*$|사진전/i.test(title)) ||
          // "신인상 모집" reads like a program by its 모집, but it is an award.
          (c?.kind === '교내 프로그램' && /어워드|어워즈|award|신인상|문학상|상\s*모집\s*$/i.test(title))
        ? '공모전·대회'
        : null;
  if (!kind) return null;
  const organizer = detail?.organizer || item.organizer;
  let applyEnd = detail?.applyEnd || null;
  // "D+5 마감" on the closed list gives the deadline relative to today.
  if (!applyEnd && item.dday !== null && /마감/.test(item.statusText))
    applyEnd = iso(new Date(+new Date(today) + item.dday * DAY));
  const eligibility = detail?.eligibility || null;
  return {
    id: 'wevity:' + item.ix,
    source: 'wevity',
    sourceName: '위비티',
    externalId: item.ix,
    rawTitle: title,
    title: displayTitle(title),
    seriesKey: seriesKey(title, organizer),
    edition: editionOf(title),
    organizer: organizer || null,
    eligibility,
    restriction: restrictionOf(`${title} ${eligibility || ''}`),
    fields: detail?.fields || item.fields,
    postedAt: null,
    applyStart: detail?.applyStart || null,
    applyEnd,
    url: wevityUrl(item.ix),
    applyUrl: detail?.homepage || null,
    official: false,
    kind,
    reason: c?.reason || '위비티 공모전 분류',
  };
}

// Pull "접수 기간" style dates out of a board article body.
export function bodyDates(body: string, postedAt: string) {
  const s = body.normalize('NFKC');
  const year = Number(postedAt.slice(0, 4));
  const DATE = String.raw`(?:(20\d{2})\s*[.\-/년]\s*)?(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?\.?\s*(?:\([월화수목금토일]\))?`;
  const label =
    /(?:접수|신청|응모|모집|제출|참가\s*신청)\s*(?:기간|기한|일정|마감)?\s*[:：]?\s*/;
  const range = new RegExp(label.source + DATE + String.raw`[^~∼\-]{0,20}[~∼\-]\s*` + DATE);
  const until = new RegExp(label.source + String.raw`[^\n]{0,15}?` + DATE + String.raw`[^\n]{0,15}?(?:까지|마감)`);
  const mk = (y: string | undefined, m: string, d: string, ref?: string) => {
    let yy = y ? Number(y) : year;
    // A deadline in January for a December post belongs to next year.
    if (!y && ref && `${yy}-${m.padStart(2, '0')}` < ref.slice(0, 7)) yy++;
    const v = `${yy}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return validDate(v) ? v : null;
  };
  const r = s.match(range);
  if (r) {
    const start = mk(r[1], r[2], r[3], postedAt);
    const end = mk(r[4] || r[1], r[5], r[6], start || postedAt);
    if (start && end && end >= start) return { start, end };
  }
  const u = s.match(until);
  if (u) return { start: null, end: mk(u[1], u[2], u[3], postedAt) };
  return { start: null, end: null };
}

// A contest notice posted on a school board. Posts by a school unit about its
// own contest count as the organizer's official announcement.
export function boardContest(n: {
  title: string;
  content: string;
  date: string;
  source: string;
  url: string | null;
  kind: Kind;
  reason?: string;
  status?: '마감' | null;
}): Contest | null {
  if (n.kind !== '공모전·대회' || !n.url) return null;
  const dates = n.content ? bodyDates(n.content, n.date) : { start: null, end: null };
  const internal =
    /경북대|KNU|본교|교내|사업단|센터|교육원|학부|연구원|단과대|대학원/.test(n.title);
  const organizer =
    n.title.match(/^\s*\[([^\]]{2,30}(?:사업단|센터|교육원|연구원|학부|학과|본부|처|원))\]/)?.[1] ||
    (internal ? '경북대학교' : null);
  return {
    id: 'board:' + n.url,
    source: 'board',
    sourceName: n.source,
    externalId: n.url,
    rawTitle: n.title,
    title: displayTitle(n.title),
    seriesKey: seriesKey(n.title, organizer),
    edition: editionOf(n.title),
    organizer,
    eligibility: null,
    restriction: restrictionOf(`${n.title} ${n.content.slice(0, 3000)}`),
    fields: null,
    postedAt: n.date,
    applyStart: dates.start,
    applyEnd: dates.end,
    url: n.url,
    applyUrl: null,
    official: internal,
    kind: '공모전·대회',
    reason: n.reason || '',
    closedByTitle: n.status === '마감',
  };
}
