// Text helpers shared by collectors and the forecast: categories, dates and
// the "same event in a different year" key.

export const CATEGORIES = {
  contest: '공모전·대회',
  activity: '대외활동',
  scholarship: '장학금',
  intl: '국제·교환',
  career: '취업·진로',
  etc: '기타',
} as const;
export type Category = keyof typeof CATEGORIES;
export const isCategory = (v: unknown): v is Category =>
  typeof v === 'string' && v in CATEGORIES;

const RULES: [Category, RegExp][] = [
  ['scholarship', /장학|학자금|등록금\s*지원|생활비\s*지원/],
  ['intl', /교환학생|파견|해외\s*(?:단기\s*)?(?:연수|탐방|인턴|봉사)|단기\s*연수|어학연수|국제\s*(?:교류|학생)|유학|글로벌\s*(?:챌린지|프론티어)|방문학생|summer\s*session|exchange/i],
  ['contest', /공모전|공모|경진대회|경연|대회|챌린지|해커톤|hackathon|challenge|contest|competition|어워즈|어워드|award/i],
  ['activity', /서포터즈|기자단|홍보대사|대외활동|봉사단|앰배서더|ambassador|멘토링|멘토\s*모집|체험단|탐방단/i],
  ['career', /채용|인턴|취업|일자리|직무|현장실습|박람회|설명회|면접|자기소개서|커리어|진로/],
];

/** Best category for a title, or the board's own category when nothing matches. */
export function classify(title: string, fallback: Category = 'etc'): Category {
  const t = title.normalize('NFKC');
  for (const [cat, re] of RULES) if (re.test(t)) return cat;
  return fallback;
}

/** Titles that announce results or follow-ups rather than a new call. */
export function isFollowUp(title: string) {
  return /(?:수상자|합격자|선발\s*결과|결과\s*(?:발표|공고|안내)|최종\s*선정|시상식|추가\s*모집\s*결과|명단)/.test(
    title.normalize('NFKC'),
  );
}

/**
 * Removes years, editions, dates and filler so one event lines up across years.
 * Spaces go too: "차세대 반도체" one year is "차세대반도체" the next. Raise
 * KEY_RULES when these rules change, so stored keys are worked out again.
 */
export const KEY_RULES = 2;
export function seriesKey(title: string) {
  let t = title.normalize('NFKC').toLowerCase();
  t = t
    .replace(/\((?:~|∼)?[^()]*\d{1,2}\s*[./월]\s*\d{1,2}[^()]*\)/g, ' ') // (~3.15), (3/2~3/9)
    .replace(/\b20\d{2}\s*[-~]\s*20\d{2}\b/g, ' ')
    .replace(/\b(?:20)?\d{2}\s*(?:년도?|학년도)/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/제?\s*\d+\s*(?:회|기|차|th|st|nd|rd)(?![\p{L}\p{N}])/gu, ' ')
    .replace(/\d{1,2}\s*[./]\s*\d{1,2}\s*(?:\([^)]*\))?/g, ' ')
    .replace(/(?:마감|연장|재공고|추가\s*모집|수정|긴급|필독|중요|new|공지)/g, ' ')
    .replace(/(?:안내|공고|알림|모집|신청|접수|개최)(?:\s*(?:안내|공고|알림))?/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return t;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const validIso = (s: string) => {
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(+d) && isoDate(d) === s;
};
export const DAY = 86_400_000;
export const addDays = (iso: string, n: number) =>
  isoDate(new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY));
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);

/** Today in Korea, as YYYY-MM-DD. */
export const todayKst = (now = new Date()) => isoDate(new Date(+now + 9 * 3600_000));

/** First date found in board text: 2026.03.02, 2026-3-2, 26.03.02, 2026년 3월 2일. */
export function parseDate(text: string, today = todayKst()): string | null {
  const s = text.normalize('NFKC');
  let m = s.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
  if (m) return toIso(+m[1], +m[2], +m[3]);
  m = s.match(/(?<!\d)(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(?!\d)/);
  if (m) return toIso(2000 + +m[1], +m[2], +m[3]);
  // "03.02" or "03-02" with no year on boards that show only recent posts.
  m = s.match(/(?<![\d.])(\d{1,2})[.\-/](\d{1,2})(?![\d.])/);
  if (m) {
    const y = +today.slice(0, 4);
    const v = toIso(y, +m[1], +m[2]);
    return v && v > today ? toIso(y - 1, +m[1], +m[2]) : v;
  }
  return null;
}
function toIso(y: number, mo: number, d: number) {
  const v = `${y}-${pad(mo)}-${pad(d)}`;
  return validIso(v) ? v : null;
}

export function cleanTitle(title: string) {
  return title
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .replace(/^(?:\[?(?:new|공지|필독)\]?\s*)+/i, '')
    .trim();
}
