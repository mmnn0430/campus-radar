/** 받침 유무에 따라 '은/는'을 고른다. 한글이 아니면 '은(는)'. */
export function eunNeun(word: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return `${word}은(는)`;
  return `${word}${code % 28 ? '은' : '는'}`;
}
