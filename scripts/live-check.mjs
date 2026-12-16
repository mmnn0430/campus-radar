import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === './campus' ? './campus.ts' : specifier, context);
  },
});
const { collect, defaults, fetchHtml } = await import('../lib/boards.ts');
const { analyze, parseNotices, articleBody } = await import('../lib/campus.ts');
for (const s of defaults) {
  const { html, url } = await fetchHtml(s.url);
  const parsed = parseNotices(html, s.name, url);
  assert.ok(parsed.datedRows > 0, s.name + ' has no dated rows');
  const record = parsed.notices.find((n) => n.url);
  if (record) {
    const detail = await fetchHtml(record.url);
    const body = articleBody(detail.html);
    assert.ok(body.length > 0, s.name + ' article body missing');
    console.log(
      JSON.stringify({
        source: s.name,
        title: record.title,
        date: record.date,
        url: record.url,
        bodyLength: body.length,
      }),
    );
  }
}
const result = await collect(defaults),
  data = analyze(result.notices);
console.log(
  JSON.stringify(
    {
      collected: data.collected,
      forecast: data.predictions,
      comparisons: data.comparisons.length,
      sources: result.sources,
      bodiesChecked: result.bodiesChecked,
    },
    null,
    2,
  ),
);
assert.ok(data.collected > 0);
assert.ok(
  result.sources.every(
    (s) => s.status === 'connected' || s.status === 'partial',
  ),
);
assert.ok(
  data.predictions.every(
    (p) => p.history.length >= 2 && p.history.every((n) => n.url),
  ),
);
