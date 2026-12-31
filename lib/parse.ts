// Turns fetched pages into posting candidates: RSS feeds, ordinary board lists
// and Wevity's contest list.
import * as cheerio from 'cheerio';
import { addDays, cleanTitle, parseDate, todayKst, validIso } from './text.ts';

export type Item = {
  title: string;
  url: string;
  postedAt: string | null;
  applyStart?: string | null;
  applyEnd?: string | null;
  organizer?: string | null;
  /** The list marks it as not open for applications yet. */
  upcoming?: boolean;
};

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

export function parseRss(xml: string): Item[] {
  const $ = cheerio.load(xml, { xml: true });
  const out: Item[] = [];
  $('item, entry').each((_, el) => {
    const e = $(el);
    const title = cleanTitle(e.children('title').first().text());
    const link =
      squash(e.children('link').first().text()) || e.children('link').first().attr('href') || '';
    const raw =
      e.children('pubDate').text() || e.children('published').text() || e.children('updated').text() ||
      e.children('dc\\:date').text();
    let postedAt: string | null = null;
    if (raw) {
      const d = new Date(raw.trim());
      postedAt = Number.isNaN(+d) ? parseDate(raw) : todayKst(d);
    }
    if (title && /^https?:\/\//.test(link)) out.push({ title, url: link, postedAt });
  });
  return out;
}

/** Detail links hidden behind JavaScript on common Korean university boards. */
export function scriptLink(onclick: string, base: URL): string | null {
  const args = [...onclick.matchAll(/['"]([\w-]+)['"]/g)].map((m) => m[1]);
  if (/doRead\(/.test(onclick) && base.hostname.endsWith('knu.ac.kr')) {
    if (base.pathname.includes('stdList.action') && args.length === 3) {
      const u = new URL('stdViewBtin.action', base);
      u.search = new URLSearchParams({
        bbs_cde: args[0], note_div: args[1], bltn_no: args[2],
        menu_idx: base.searchParams.get('menu_idx') || '',
      }).toString();
      return u.toString();
    }
    if (args.length === 4) {
      const u = new URL('viewBtin.action', base);
      u.search = new URLSearchParams({
        'btin.doc_no': args[0], 'btin.appl_no': args[1], 'btin.bbs_cde': args[2],
        'btin.note_div': args[3], menu_idx: base.searchParams.get('menu_idx') || '',
      }).toString();
      return u.toString();
    }
  }
  return null;
}

/**
 * Reads an ordinary board list. Each row (table row or list item) needs one
 * link with a title and a date somewhere in the row. The container with the
 * most such rows wins, which skips menus and footers.
 */
export function parseBoard(html: string, pageUrl: string, today = todayKst()): Item[] {
  const $ = cheerio.load(html);
  $('script, style, nav, header, footer').remove();
  const base = new URL(pageUrl);
  const groups = new Map<unknown, Item[]>();
  $('tr, li').each((_, el) => {
    const row = $(el);
    if (row.find('tr, li').length) return; // only innermost rows
    let best: { title: string; href: string; onclick: string } | null = null;
    row.find('a').each((_, a) => {
      const link = $(a);
      const title = cleanTitle(link.attr('title') && link.text().trim().length < 4 ? link.attr('title')! : link.text());
      if (title.length < 4 || /^\d+$/.test(title)) return;
      if (!best || title.length > best.title.length)
        best = { title, href: link.attr('href') || '', onclick: link.attr('onclick') || '' };
    });
    if (!best) return;
    const b = best as { title: string; href: string; onclick: string };
    // Date text outside the title, so a date inside a title is not the posting date.
    const rowText = squash(row.text().replace(b.title, ' '));
    const postedAt = parseDate(rowText.match(/(?:20)?\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}|\d{1,2}[.\-/]\d{1,2}(?![.\-/\d])/)?.[0] || '', today);
    if (!postedAt) return;
    let url: string | null = null;
    if (b.href && !/^(?:javascript:|#)/i.test(b.href)) {
      try { url = new URL(b.href, base).toString(); } catch { url = null; }
    } else {
      url = scriptLink(b.href + ' ' + b.onclick, base);
    }
    // A link we cannot resolve still points students at the board itself.
    url ??= pageUrl;
    const parent = el.parent!;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent)!.push({ title: b.title.replace(/\s*새\s*글$|\s*new$/i, ''), url, postedAt });
  });
  let rows: Item[] = [];
  for (const g of groups.values()) if (g.length > rows.length) rows = g;
  return rows.length >= 2 ? rows : [];
}

/** Wevity list page (공모전 section). D-day gives the deadline relative to today. */
export function parseWevity(html: string, today = todayKst()): Item[] {
  const $ = cheerio.load(html);
  const out: Item[] = [];
  $('ul.list > li').each((_, el) => {
    const li = $(el);
    if (li.hasClass('top')) return;
    const a = li.find('.tit a').first();
    const ix = a.attr('href')?.match(/ix=(\d+)/)?.[1];
    if (!ix) return;
    a.find('span').remove();
    const title = cleanTitle(a.text());
    const day = squash(li.find('.day').text());
    const dd = day.match(/D\s*([-+])\s*(\d+)/);
    let applyEnd: string | null = null;
    if (dd) {
      const n = Number(dd[2]) * (dd[1] === '-' ? 1 : -1);
      applyEnd = addDays(today, n);
    } else if (/오늘\s*마감|D-day/i.test(day)) applyEnd = today;
    out.push({
      title,
      url: `https://www.wevity.com/?c=find&s=1&gub=1&gbn=view&ix=${ix}`,
      postedAt: null,
      applyEnd: applyEnd && validIso(applyEnd) ? applyEnd : null,
      organizer: squash(li.find('.organ').text()) || null,
      upcoming: li.find('.dday').hasClass('future') || /접수\s*예정/.test(day),
    });
  });
  return out;
}

/** Wevity answers for a notice it took down with a normal page that only says so. */
export const wevityRemoved = (html: string) => html.includes('이미 삭제된 데이터');

export type Period = { applyStart: string | null; applyEnd: string | null; homeUrl: string | null; prize: string | null };
/**
 * The summary table on top of a Wevity notice: application period, prize and
 * the contest's own page. The notice text, poster and files below it are not
 * read out or kept. Null when the page has no such table.
 */
export function parseWevityPeriod(html: string): Period | null {
  const $ = cheerio.load(html);
  if (!$('.cd-info-list > li').length) return null;
  const field = (label: string) =>
    $('.cd-info-list > li').filter((_, el) => squash($(el).children('.tit').first().text()) === label).first();
  const value = (label: string) => {
    const li = field(label).clone();
    li.children('.tit, .cil-dday').remove();
    return squash(li.text());
  };
  const days = [...(value('접수기간') || $('input[name="during"]').attr('value') || '').matchAll(/20\d{2}-\d{2}-\d{2}/g)]
    .map((m) => m[0]).filter(validIso);
  const [a, b] = days;
  const ok = days.length === 2 && a <= b;
  let homeUrl: string | null = null;
  try {
    const u = new URL(field('홈페이지').find('a').attr('href') || value('홈페이지'));
    if (/^https?:$/.test(u.protocol)) homeUrl = u.toString();
  } catch { /* no usable address */ }
  return { applyStart: ok ? a : null, applyEnd: ok ? b : null, homeUrl, prize: value('총 상금').slice(0, 40) || null };
}
