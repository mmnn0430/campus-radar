import type { Prediction } from './campus';

export const MAX_KEYWORDS = 5;
export const MAX_KEYWORD_LENGTH = 30;
const normalize = (value: string) =>
  value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

export function validateKeywords(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_KEYWORDS)
    throw new Error('관심 키워드는 최대 5개까지 설정할 수 있어요.');
  const seen = new Set<string>();
  return value.map((keyword) => {
    if (typeof keyword !== 'string' || /[\u0000-\u001f\u007f]/u.test(keyword))
      throw new Error('키워드를 올바르게 입력해 주세요.');
    const clean = keyword.normalize('NFKC').replace(/\s+/gu, ' ').trim();
    if (clean.length < 2 || clean.length > MAX_KEYWORD_LENGTH)
      throw new Error('키워드는 2~30자로 입력해 주세요.');
    const key = normalize(clean);
    if (seen.has(key)) throw new Error('이미 추가한 키워드예요.');
    seen.add(key);
    return clean;
  });
}

function keywordIndex(text: string, keyword: string) {
  const value = normalize(text),
    term = normalize(keyword);
  if (!term) return -1;
  let start = 0;
  while (start <= value.length) {
    const index = value.indexOf(term, start);
    if (index < 0) return -1;
    // Short Latin terms such as AI must not match unrelated words like training.
    const latin = /^[a-z0-9 .+_-]+$/u.test(term);
    if (
      !latin ||
      (!/[a-z0-9]/u.test(value[index - 1] || '') &&
        !/[a-z0-9]/u.test(value[index + term.length] || ''))
    )
      return index;
    start = index + term.length;
  }
  return -1;
}

export type InterestMatch = {
  keyword: string;
  field: 'title' | 'content';
  excerpt: string;
  url: string | null;
  date: string;
};
export function interestMatches(
  prediction: Prediction,
  keywords: readonly string[],
): InterestMatch[] {
  return keywords.flatMap((keyword) => {
    for (const field of ['title', 'content'] as const) {
      for (const notice of prediction.history) {
        const text = notice[field] || '';
        const index = keywordIndex(text, keyword);
        if (index < 0) continue;
        const normalized = text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
        const start = Math.max(0, index - 35);
        return [
          {
            keyword,
            field,
            date: notice.date,
            url: notice.url,
            excerpt:
              (start ? '…' : '') +
              normalized.slice(start, start + 140) +
              (normalized.length > start + 140 ? '…' : ''),
          },
        ];
      }
    }
    return [];
  });
}

export function interestPredictions(
  predictions: readonly Prediction[],
  keywords: readonly string[],
) {
  // Filter AFTER the full analysis, so this year's notices still suppress repeats.
  return predictions.filter(
    (prediction) => interestMatches(prediction, keywords).length > 0,
  );
}
