const urls = process.argv.slice(2);
for (const url of urls) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const html = await r.text();
  console.log(url, r.status);
  console.log(
    html
      .match(/<tr\b[\s\S]*?<\/tr>/gi)
      ?.slice(1, 3)
      .join('\n'),
  );
  console.log(
    [...html.matchAll(/(?:class|id)="([^"]*(?:content|view|cont)[^"]*)"/gi)]
      .map((x) => x[1])
      .slice(-40),
  );
  const body = html.search(
    /class="[^"]*(?:view_cont|board_cont|board_txt|board_view_content|viewCon)/i,
  );
  if (body >= 0) console.log(html.slice(body, body + 2200));
}
