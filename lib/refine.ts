// Decides which collected notices a person sees. In order: their own "show"
// or "hide", their muted words, the admin's choices for everyone, then the
// automatic filter for ads and school admin notices.
import type { Marks, Posting } from './db.ts';
import { majorByKey } from './majors.ts';
import { noiseReason } from './relevance.ts';

export type HiddenWhy = { reason: string; by: 'me' | 'admin' | 'auto' };
export type Refined = { kept: Posting[]; hidden: { p: Posting; why: HiddenWhy }[] };
export type Choices = { mine: Marks; everyone: Marks; myWords: string[]; everyoneWords: string[] };

const has = (title: string, words: string[]) => {
  const t = title.normalize('NFKC').toLowerCase();
  return words.find((w) => t.includes(w.normalize('NFKC').toLowerCase())) ?? null;
};

export function why(p: Posting, c: Choices): HiddenWhy | null {
  const mine = c.mine.get(p.seriesKey);
  if (mine === 'show') return null;
  if (mine === 'hide') return { reason: '내가 숨김', by: 'me' };
  const w = has(p.title, c.myWords);
  if (w) return { reason: `'${w}' 단어 숨김`, by: 'me' };
  const all = c.everyone.get(p.seriesKey);
  if (all === 'show') return null;
  if (all === 'hide') return { reason: '관리자가 숨김', by: 'admin' };
  const aw = has(p.title, c.everyoneWords);
  if (aw) return { reason: `'${aw}' 단어 숨김(관리자)`, by: 'admin' };
  // The listed contests were picked by hand; a word in their name must not hide them.
  const auto = majorByKey(p.seriesKey) ? null : noiseReason(p.title, p.category);
  return auto ? { reason: auto, by: 'auto' } : null;
}

export function refine(postings: Posting[], c: Choices): Refined {
  const out: Refined = { kept: [], hidden: [] };
  for (const p of postings) {
    const w = why(p, c);
    if (w) out.hidden.push({ p, why: w });
    else out.kept.push(p);
  }
  return out;
}

/** Plain search over titles and organizers. */
export function matches(p: Pick<Posting, 'title' | 'organizer' | 'sourceName'>, q: string) {
  const t = `${p.title} ${p.organizer ?? ''} ${p.sourceName}`.normalize('NFKC').toLowerCase();
  return q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}
