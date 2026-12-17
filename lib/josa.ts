// Picks the particle that fits the word before it, as a Korean reader says it.
const CONSONANT_END = /[lmnr013678]$/i; // 엘, 엠, 엔, 알, 영, 일, 삼, 육, 칠, 팔

/** '은' after a final consonant, '는' after a vowel; Latin letters and digits by how they are read. */
export function eunNeun(word: string): string {
  const w = word.trim();
  const code = w.charCodeAt(w.length - 1) - 0xac00;
  if (code >= 0 && code <= 11171) return `${word}${code % 28 ? '은' : '는'}`;
  if (/[a-z0-9]$/i.test(w)) return `${word}${CONSONANT_END.test(w) ? '은' : '는'}`;
  return `${word}은(는)`;
}
