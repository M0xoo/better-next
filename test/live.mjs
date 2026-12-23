// Runs the ranking logic on live YouTube data: node test/live.mjs [videoId...]
import '../better-next/core.js';
const B = globalThis.BetterNext;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['aircAruvnKk'];
for (const id of ids) {
  const html = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: { 'accept-language': 'en', cookie: 'SOCS=CAI' } }).then((r) => r.text());
  const cur = B.readCurrent(html);
  if (!cur) { console.log(id, 'could not read', html.length); continue; }
  const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1];
  const side = B.collectVideos(B.extractJson(html, 'ytInitialData'), 'sidebar');
  const qs = B.buildQueries(cur);
  const res = await Promise.all(qs.map((query) => fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: version, hl: 'en' } }, query }),
  }).then(async (r) => (r.headers.get('content-type')?.includes('json') ? r.json() : (console.log('search refused:', r.status, (await r.text()).slice(0, 150)), {})))));
  const found = res.flatMap((d) => B.collectVideos(d, 'search'));
  console.log(`\n### ${cur.title} — ${cur.channel}  [sidebar ${side.length}, search ${found.length}]`);
  console.log('queries:', qs);
  console.log('YouTube first:', side.slice(0, 3).map((s) => s.title).join(' || '));
  for (const c of B.rank(cur, [...side, ...found]).slice(0, 6)) console.log(c.score.toFixed(2), c.topic.toFixed(2), '|', c.title, '—', c.channel, '|', c.reason);
}
