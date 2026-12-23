// Pure logic: reads YouTube's page data and ranks candidates. No DOM, no chrome.* APIs,
// so the same file runs in the content script and in the Node tests.
(function (root) {
  const STOP = new Set((
    'a an the and or but if of to in on at for from with by as is are was were be been it its this that these those ' +
    'i you he she we they my your his her our their me us them what why how when where who which do does did done can could will would ' +
    'should not no yes so than then there here just very more most all any some into over about out up down off vs ft feat ' +
    'le la les un une des du de et ou en dans sur pour avec est sont ce cette ces que qui quoi comment pourquoi je tu il elle nous vous ' +
    'el los las una y o en para con es son como por qué del al ' +
    'في من على الى إلى عن مع هذا هذه ما هو هي كيف لماذا و أو ' +
    // words that describe the upload, not the topic
    'official remaster remastered mv version performance video audio lyrics lyric hd hq 4k 1080p full new live stream watch episode ep part chapter lesson lecture season ' +
    'youtube channel subscribe follow instagram twitter facebook tiktok patreon discord link links http https www com video videos'
  ).split(/\s+/));

  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

  function tokens(text) {
    const out = [];
    const clean = (text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ');
    for (const s of segmenter.segment(clean)) {
      if (!s.isWordLike) continue;
      let w = s.segment.replace(/['’]s$/, '');
      if (STOP.has(w) || /^\d$/.test(w) || (w.length < 2 && /[a-z]/.test(w))) continue;
      // light plural folding: networks -> network
      if (/^[a-z]{4,}s$/.test(w) && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
      out.push(w);
    }
    return out;
  }

  // ---------- reading YouTube data ----------

  // Pulls `name = {...}` out of a page by matching braces (strings can contain braces).
  function extractJson(html, name) {
    const at = html.search(new RegExp(name + '\\s*=\\s*\\{'));
    if (at < 0) return null;
    const start = html.indexOf('{', at);
    let depth = 0, inStr = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (inStr) {
        if (c === '\\') i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
      }
    }
    return null;
  }

  const runs = (t) => (!t ? '' : t.simpleText || t.content || (t.runs || []).map((r) => r.text).join(''));

  function toSeconds(s) {
    if (!/^\d+(:\d{2})+$/.test(s || '')) return 0;
    return s.split(':').reduce((a, n) => a * 60 + Number(n), 0);
  }

  function find(node, key) {
    if (!node || typeof node !== 'object') return undefined;
    if (node[key] !== undefined) return node[key];
    for (const k in node) {
      const hit = find(node[k], key);
      if (hit !== undefined) return hit;
    }
    return undefined;
  }

  function fromVideoRenderer(r) {
    const overlays = r.thumbnailOverlays || [];
    return {
      id: r.videoId,
      title: runs(r.title),
      channel: runs(r.longBylineText || r.shortBylineText || r.ownerText),
      snippet: (r.detailedMetadataSnippets || []).map((s) => runs(s.snippetText)).join(' '),
      seconds: toSeconds(runs(r.lengthText)),
      meta: [runs(r.shortViewCountText || r.viewCountText), runs(r.publishedTimeText)].filter(Boolean).join(' · '),
      watched: find(overlays, 'percentDurationWatched') || 0,
    };
  }

  function fromLockup(l) {
    if (l.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;
    const md = l.metadata?.lockupMetadataViewModel;
    const rows = (md?.metadata?.contentMetadataViewModel?.metadataRows || [])
      .map((r) => (r.metadataParts || []).map((p) => p.accessibilityLabel || runs(p.text)).filter(Boolean));
    let seconds = 0;
    (function badges(n) {
      if (!n || typeof n !== 'object') return;
      if (n.thumbnailBadgeViewModel) seconds = seconds || toSeconds(n.thumbnailBadgeViewModel.text);
      for (const k in n) badges(n[k]);
    })(l.contentImage);
    return {
      id: l.contentId,
      title: runs(md?.title),
      channel: rows[0]?.[0] || '',
      snippet: '',
      seconds,
      meta: rows.slice(1).flat().join(' · '),
      watched: find(l.contentImage, 'thumbnailOverlayProgressBarViewModel')?.startPercent || 0,
    };
  }

  // Collects every playable video in a YouTube response. A video without a length is
  // live, upcoming or a Short, none of which make a good automatic next video.
  function collectVideos(data, source) {
    const out = new Map();
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      let v = null;
      if (n.videoRenderer?.videoId) v = fromVideoRenderer(n.videoRenderer);
      else if (n.compactVideoRenderer?.videoId) v = fromVideoRenderer(n.compactVideoRenderer);
      else if (n.lockupViewModel) v = fromLockup(n.lockupViewModel);
      if (v) {
        if (v.id && v.title && v.seconds && !out.has(v.id)) out.set(v.id, { ...v, source, rank: out.size });
        return;
      }
      for (const k in n) walk(n[k]);
    })(data);
    return [...out.values()];
  }

  function readCurrent(html) {
    const player = extractJson(html, 'ytInitialPlayerResponse');
    const d = player?.videoDetails;
    if (!d) return null;
    return {
      id: d.videoId,
      title: d.title || '',
      channel: d.author || '',
      description: d.shortDescription || '',
      keywords: d.keywords || [],
      seconds: Number(d.lengthSeconds) || 0,
      live: !!d.isLive,
      music: player.microformat?.playerMicroformatRenderer?.category === 'Music',
    };
  }

  // ---------- understanding the current video ----------

  // "Chapter 3", "Ep. 12", "Part 2", "#4" ...
  const SERIES = /(?:\b(?:chapter|part|pt|episode|ep|lesson|lecture|day|week|volume|vol|partie|épisode|leçon|cours|capítulo|parte)\b\.?\s*#?\s*|#\s?|(?:الحلقة|الجزء|الدرس)\s*)(\d{1,4})/iu;

  function episode(title) {
    const m = (title || '').match(SERIES);
    return m ? Number(m[1]) : null;
  }

  // Same title apart from one number that goes up by one: "Collection 1" -> "Collection 2".
  function isNumberedSequel(a, b) {
    const nums = (t) => (t.match(/\d+/g) || []).map(Number);
    const shape = (t) => tokens(t.replace(/[([{].*?[)\]}]/g, ' ').replace(/\d+/g, ' ')).join(' ');
    const x = nums(a), y = nums(b);
    if (!x.length || x.length !== y.length || !shape(a) || shape(a) !== shape(b)) return false;
    const diff = x.map((n, i) => y[i] - n).filter((d) => d !== 0);
    return diff.length === 1 && diff[0] === 1;
  }

  // Music titles are usually "Artist - Song".
  function songParts(cur) {
    const m = cur.title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    return m ? { artist: m[1], song: m[2] } : { artist: cur.channel.replace(/ - Topic$|VEVO$/i, ''), song: cur.title };
  }

  // Weighted words: the title matters most, then the tags, then the opening of the description.
  function profile(cur) {
    const w = new Map();
    const add = (text, weight, cap) => {
      const seen = new Map();
      for (const t of tokens(text)) {
        const n = (seen.get(t) || 0) + 1;
        seen.set(t, n);
        if (n <= cap) w.set(t, (w.get(t) || 0) + weight);
      }
    };
    add(cur.title, 3, 1);
    add(cur.keywords.slice(0, 15).join(' '), 1, 2);
    add(cur.description.slice(0, 500), 0.4, 2);
    if (cur.music) {
      // For a song the artist is the topic. The song's own words are not: they only find it again.
      const { artist, song } = songParts(cur);
      for (const t of tokens(song)) w.delete(t);
      add(artist, 3, 1);
    } else {
      // The channel's own name says who made it, not what it is about.
      for (const t of tokens(cur.channel)) w.delete(t);
    }
    return w;
  }

  function buildQueries(cur) {
    const title = cur.title.replace(/[([{].*?[)\]}]/g, ' ').replace(/[|•·#"“”]/g, ' ').replace(/\s+/g, ' ').trim() || cur.title;
    const top = [...profile(cur)].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t).join(' ');
    // Searching for a song's title only finds the same song again.
    const { artist, song } = songParts(cur);
    const qs = cur.music
      ? [`${artist} songs`, `${cur.channel} ${top}`, `songs like ${artist} ${song}`.slice(0, 80)]
      : [title, `${cur.channel} ${top}`, top];
    const n = episode(cur.title);
    if (n !== null) qs.unshift(`${cur.channel} ${cur.title.replace(SERIES, (m, d) => m.slice(0, m.length - d.length) + (n + 1))}`);
    return [...new Set(qs.map((q) => q.trim().slice(0, 120)).filter(Boolean))];
  }

  // ---------- ranking ----------

  const MIN_TOPIC = 0.1;

  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  function overlap(a, b) {
    const A = new Set(a), B = new Set(b);
    if (!A.size || !B.size) return 0;
    let n = 0;
    for (const t of A) if (B.has(t)) n++;
    return n / (A.size + B.size - n);
  }

  /**
   * @param cur        current video
   * @param candidates videos from the sidebar and from topic searches
   * @param ctx        { history: [{id,title,at}], rejected: [id] }
   * @returns candidates, best first, each with `score` (0..~1.6) and `reason`
   */
  function rank(cur, candidates, ctx = {}) {
    const history = ctx.history || [];
    const seen = new Set([cur.id, ...history.map((h) => h.id), ...(ctx.rejected || [])]);
    const pool = new Map();
    for (const c of candidates) {
      if (seen.has(c.id) || c.watched > 80) continue;
      const old = pool.get(c.id);
      if (old) { old.hits++; old.snippet = old.snippet || c.snippet; }
      else pool.set(c.id, { ...c, hits: 1 });
    }
    const list = [...pool.values()].filter((c) => c.seconds > 61);
    if (!list.length) return [];

    const prof = profile(cur);
    const docs = list.map((c) => {
      const channel = new Set(tokens(c.channel));
      return { title: tokens(c.title).filter((t) => cur.music || !channel.has(t)), snippet: tokens(c.snippet) };
    });

    // Words found in nearly every candidate say little; rare shared words say a lot.
    const df = new Map();
    for (const d of docs) for (const t of new Set([...d.title, ...d.snippet])) df.set(t, (df.get(t) || 0) + 1);
    const idf = (t) => Math.log(1 + (list.length + 1) / ((df.get(t) || 0) + 1));
    const curTitle = tokens(cur.title);
    const curNorm = Math.sqrt([...prof].reduce((s, [t, w]) => s + (w * idf(t)) ** 2, 0)) || 1;

    // The words that identify this exact video. A candidate with all of them is the same thing again.
    const own = new Set(tokens(cur.music ? songParts(cur).song : cur.title));
    if (!cur.music) for (const t of tokens(cur.channel)) own.delete(t);

    // What the last few videos of this sitting were about.
    const recent = history.filter((h) => h.at > Date.now() - 2 * 3600e3).slice(-4);
    const session = new Set(recent.flatMap((h) => tokens(h.title)));
    const curEp = episode(cur.title);

    const scored = list.map((c, i) => {
      const { title, snippet } = docs[i];
      const vec = new Map();
      for (const t of new Set(title)) vec.set(t, 1);
      for (const t of new Set(snippet)) if (!vec.has(t)) vec.set(t, 0.3);
      let dot = 0, norm = 0;
      const shared = [];
      for (const [t, w] of vec) {
        const x = w * idf(t);
        norm += x * x;
        if (prof.has(t)) {
          dot += x * prof.get(t) * idf(t);
          if (w === 1) shared.push([t, prof.get(t) * idf(t)]);
        }
      }
      const topic = norm ? dot / (Math.sqrt(norm) * curNorm) : 0;
      const sameChannel = same(c.channel, cur.channel);
      const ep = episode(c.title);
      const titleOverlap = overlap(title, curTitle);
      const inSeries = sameChannel && curEp !== null && ep !== null && titleOverlap > 0.1;
      const isNext = (inSeries && ep === curEp + 1) || (sameChannel && isNumberedSequel(cur.title, c.title));
      // One or two ordinary words ("zoo") are a subject, not a fingerprint. Song names are short, so they are exempt.
      const again = own.size >= (cur.music ? 1 : 3) && [...own].every((t) => title.includes(t));

      let score = topic;
      if (isNext) score += 1;
      else if (inSeries && ep < curEp) score -= 0.35; // do not go backwards
      else if (inSeries) score -= 0.1; // do not skip ahead
      if (sameChannel) score += topic > 0.08 ? 0.12 : 0.02;
      if (c.hits > 1) score += 0.05;
      if (c.source === 'sidebar') score += 0.05 / (1 + c.rank / 5);
      if (session.size) score += 0.12 * overlap(title, [...session]);
      if (!isNext && (again || (curTitle.length >= 3 && titleOverlap > 0.8))) score -= cur.music ? 0.8 : 0.3; // re-upload, cover, lyric version
      if (cur.seconds) {
        const ratio = Math.abs(Math.log(c.seconds / cur.seconds));
        // A 3h video after a 5min clip is rarely wanted, least of all after a song.
        score -= cur.music ? Math.min(0.4, 0.15 * ratio) : Math.min(0.1, 0.03 * ratio);
      }

      const words = shared.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
      const reason = isNext ? 'Next in this series'
        : cur.music && tokens(songParts(cur).artist).every((t) => [...title, ...tokens(c.channel)].includes(t)) ? `More from ${songParts(cur).artist}`
        : sameChannel && words.length ? `Same channel, also about ${words.join(', ')}`
        : words.length ? `Also about ${words.join(', ')}`
        : sameChannel ? 'Same channel'
        : 'Loosely related';
      return { ...c, score, topic, isNext, reason };
    });
    // Suggesting nothing beats suggesting something unrelated: YouTube already does the latter.
    return scored.filter((c) => c.isNext || c.topic >= MIN_TOPIC).sort((a, b) => b.score - a.score);
  }

  root.BetterNext = { tokens, extractJson, collectVideos, readCurrent, episode, profile, buildQueries, rank, toSeconds, find };
})(typeof globalThis !== 'undefined' ? globalThis : this);
