// Filtering keeps the API's newest-first order and the original article links.
export function noticeCategoryView<
  T extends { kind: string; title?: string; source?: string },
>(notices: readonly T[], selected: string, query = '') {
  const terms = query
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  // All words must appear in the title or board name. Treat punctuation literally
  // and never search article bodies (the latest-notice API does not include them).
  const matching = terms.length
    ? notices.filter((notice) => {
        const text = `${notice.title || ''} ${notice.source || ''}`
          .normalize('NFC')
          .toLowerCase();
        return terms.every((term) => text.includes(term));
      })
    : notices;
  // Badges show the available search results before selecting a category.
  const counts: Record<string, number> = {};
  for (const notice of matching)
    counts[notice.kind] = (counts[notice.kind] || 0) + 1;
  counts['전체'] = matching.length;
  return {
    counts,
    notices: matching.filter(
      (notice) => selected === '전체' || notice.kind === selected,
    ),
  };
}
