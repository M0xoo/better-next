(() => {
  const B = globalThis.BetterNext;
  const COUNTDOWN = 8;
  const DEFAULTS = { autoplay: true, ai: true };

  let settings = { ...DEFAULTS };
  let state = null; // { id, current, ranked, thinking, error, cancelled }

  // ---------- storage ----------
  const alive = () => !!chrome.runtime?.id; // false in old tabs after the extension is reloaded
  const load = (defaults) => chrome.storage.local.get(defaults);
  const videoId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
  const inPlaylist = () => new URLSearchParams(location.search).has('list');

  async function remember(cur) {
    const { history } = await load({ history: [] });
    const next = [...history.filter((h) => h.id !== cur.id), { id: cur.id, title: cur.title, at: Date.now() }].slice(-300);
    await chrome.storage.local.set({ history: next });
  }

  // ---------- finding candidates ----------
  // Sent without cookies on purpose, so these searches never enter the user's
  // YouTube search history and never influence their recommendations.
  async function search(query, client) {
    const res = await fetch('/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ context: { client }, query }),
    });
    if (!res.ok) throw new Error(`search ${res.status}`);
    return B.collectVideos(await res.json(), 'search');
  }

  async function recommend(id) {
    const html = await fetch(`/watch?v=${id}`).then((r) => r.text());
    const current = B.readCurrent(html);
    if (!current) throw new Error('could not read this video');
    const setting = (name) => html.match(new RegExp(`"${name}":"([^"]+)"`))?.[1];
    const client = { clientName: 'WEB', clientVersion: setting('INNERTUBE_CLIENT_VERSION') || '2.20261201.00.00', hl: setting('HL') || 'en', gl: setting('GL') || 'US' };

    const sidebar = B.collectVideos(B.extractJson(html, 'ytInitialData'), 'sidebar');
    const results = await Promise.allSettled(B.buildQueries(current).map((q) => search(q, client)));
    const searchDown = results.every((r) => r.status === 'rejected');
    if (searchDown) console.warn('Better Next: YouTube refused the searches, using the sidebar only.', results[0]?.reason);
    const found = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const { history, rejected } = await load({ history: [], rejected: [] });
    const past = history.filter((h) => h.id !== id);
    return { current, ranked: B.rank(current, [...sidebar, ...found], { history: past, rejected }), past, searchDown };
  }

  async function run() {
    const id = videoId();
    if (state?.id === id) return;
    closeCountdown();
    if (!id) { state = null; document.getElementById('bn-panel')?.remove(); return; }
    const mine = (state = { id, ranked: [], thinking: true });
    render();
    try {
      const { current, ranked, past, searchDown } = await recommend(id);
      if (state !== mine) return;
      Object.assign(mine, { current, ranked, searchDown });
      remember(current);

      // An explicit next episode needs no second opinion.
      if (settings.ai && ranked.length > 1 && !ranked[0].isNext) {
        render();
        const shortlist = ranked.slice(0, 8);
        const recent = past.filter((h) => h.at > Date.now() - 2 * 3600e3).slice(-3).map((h) => h.title);
        const res = await chrome.runtime.sendMessage({ type: 'ai-pick', current, shortlist, recent }).catch(() => null);
        if (state !== mine) return;
        // The user may have rejected videos while the model was thinking.
        const at = res?.ok ? mine.ranked.findIndex((c) => c.id === res.id) : -1;
        if (at >= 0 && !overlay) {
          const [c] = mine.ranked.splice(at, 1);
          mine.ranked.unshift({ ...c, reason: res.reason || c.reason, byAi: true });
        }
      }
    } catch (e) {
      if (state !== mine) return;
      console.warn('Better Next:', e);
      mine.error = true;
    }
    mine.thinking = false;
    render();
  }

  async function reject(id) {
    state.ranked = state.ranked.filter((c) => c.id !== id);
    render();
    const { rejected } = await load({ rejected: [] });
    chrome.storage.local.set({ rejected: [...rejected, id].slice(-500) });
  }

  // ---------- going to the next video ----------
  function go(id) {
    closeCountdown();
    document.dispatchEvent(new CustomEvent('better-next:go', { detail: id }));
    setTimeout(() => { if (videoId() !== id) location.assign(`/watch?v=${id}`); }, 1500);
  }

  let overlay = null;
  function closeCountdown() {
    if (!overlay) return;
    clearInterval(overlay.timer);
    overlay.node.remove();
    overlay = null;
  }

  // YouTube treats a pause this close to the end as the end, and starts its own autoplay
  // countdown underneath. Cancel that one countdown; the user's autoplay setting is untouched.
  let guard = null;
  function holdYouTubeAutoplay() {
    clearInterval(guard);
    const id = state.id;
    guard = setInterval(() => {
      const v = document.querySelector('video.html5-main-video');
      if (videoId() !== id || !v || v.duration - v.currentTime > 2) return clearInterval(guard);
      const cancel = document.querySelector('.ytp-autonav-endscreen-upnext-cancel-button');
      if (cancel?.offsetParent) cancel.click();
    }, 200);
  }

  function startCountdown() {
    const player = document.getElementById('movie_player');
    const next = state.ranked[0];
    if (!player || overlay) return;
    let left = COUNTDOWN;
    const count = el('span', { className: 'bn-count', textContent: left });
    const node = el('div', { id: 'bn-overlay' }, [
      el('div', { className: 'bn-kicker' }, ['Up next in ', count]),
      thumb(next),
      el('div', { className: 'bn-overlay-title', dir: 'auto', textContent: next.title }),
      el('div', { className: 'bn-overlay-sub', dir: 'auto', textContent: `${next.channel} · ${next.reason}` }),
      el('div', { className: 'bn-actions' }, [
        button('Cancel', 'bn-quiet', () => { state.cancelled = true; closeCountdown(); }),
        button('Play now', 'bn-primary', () => go(next.id)),
      ]),
    ]);
    // Keep clicks on the card from also toggling the player underneath.
    for (const type of ['click', 'dblclick', 'mousedown']) node.addEventListener(type, (e) => e.stopPropagation());
    player.append(node);
    const timer = setInterval(() => {
      count.textContent = --left;
      if (left <= 0) go(next.id);
    }, 1000);
    overlay = { node, timer };
  }

  // Stops a moment before the end, so YouTube never starts its own autoplay.
  function onTime(e) {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !v.classList.contains('html5-main-video')) return;
    const near = e.type === 'ended' || (v.duration > 5 && v.duration - v.currentTime < 0.6);
    if (!near) {
      // Rewound or replayed: the countdown no longer applies.
      if (overlay && v.duration - v.currentTime > 2) closeCountdown();
      if (state?.cancelled && v.duration - v.currentTime > 5) state.cancelled = false;
      return;
    }
    if (!alive() || !settings.autoplay || !state?.ranked.length || state.id !== videoId()) return;
    if (v.loop || inPlaylist() || state.current?.live || document.querySelector('#movie_player.ad-showing')) return;
    if (e.type === 'ended') e.stopImmediatePropagation();
    if (state.cancelled) return;
    v.pause();
    startCountdown();
    holdYouTubeAutoplay();
  }
  window.addEventListener('timeupdate', onTime, true);
  window.addEventListener('ended', onTime, true);
  // Pressing play during the countdown means "I am not done with this one".
  window.addEventListener('play', (e) => {
    if (overlay && e.target.classList?.contains('html5-main-video')) { state.cancelled = true; closeCountdown(); }
  }, true);

  // ---------- panel ----------
  function el(tag, props = {}, children = []) {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...children);
    return n;
  }
  function button(text, className, onclick) {
    return el('button', { type: 'button', textContent: text, className, onclick });
  }
  function time(s) {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
  }
  function thumb(c) {
    return el('div', { className: 'bn-thumb' }, [
      el('img', { src: `https://i.ytimg.com/vi/${c.id}/mqdefault.jpg`, alt: '' }),
      el('span', { textContent: time(c.seconds) }),
    ]);
  }
  function link(c, className, children) {
    return el('a', {
      href: `/watch?v=${c.id}`, className,
      onclick: (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; // let the browser open a new tab
        e.preventDefault();
        e.stopPropagation();
        go(c.id);
      },
    }, children);
  }

  function render() {
    const related = document.querySelector('ytd-watch-flexy #related');
    if (!related || !state) return;
    let panel = document.getElementById('bn-panel');
    if (!panel) panel = el('section', { id: 'bn-panel', ariaLabel: 'Better Next' });
    if (panel.nextElementSibling !== related) related.before(panel);

    const [first, ...rest] = state.ranked;
    const head = el('div', { className: 'bn-head' }, [
      el('strong', { textContent: 'Better next' }),
      el('span', { textContent: state.thinking ? 'Thinking…' : first?.byAi ? 'Chosen by on-device AI' : '' }),
    ]);
    if (!first) {
      const text = state.thinking ? 'Looking for videos related to this one…'
        : state.error ? 'Could not find related videos. YouTube will choose the next one.'
        : state.searchDown ? 'YouTube is refusing searches right now, and its own suggestions are unrelated. It will choose the next one.'
        : 'Nothing new and related found. YouTube will choose the next one.';
      panel.replaceChildren(head, el('p', { textContent: text }));
      return;
    }
    panel.replaceChildren(
      head,
      link(first, 'bn-first', [
        thumb(first),
        el('div', { className: 'bn-title', dir: 'auto', textContent: first.title }),
        el('div', { className: 'bn-sub', dir: 'auto', textContent: [first.channel, first.meta].filter(Boolean).join(' · ') }),
        el('div', { className: 'bn-why', dir: 'auto', textContent: first.reason }),
      ]),
      el('div', { className: 'bn-actions' }, [
        button('Play now', 'bn-primary', () => go(first.id)),
        button('Not this one', 'bn-quiet', () => reject(first.id)),
      ]),
      ...rest.slice(0, 4).map((c) => link(c, 'bn-row', [
        thumb(c),
        el('div', {}, [
          el('div', { className: 'bn-title', dir: 'auto', textContent: c.title }),
          el('div', { className: 'bn-sub', dir: 'auto', textContent: c.channel }),
        ]),
      ])),
    );
  }

  // ---------- start ----------
  chrome.storage.onChanged.addListener((changes) => {
    for (const k in DEFAULTS) if (changes[k]) settings[k] = changes[k].newValue ?? DEFAULTS[k];
  });
  document.addEventListener('yt-navigate-finish', run);
  // YouTube builds and rearranges the sidebar late; put the panel back when it goes missing.
  setInterval(() => {
    if (!alive()) return;
    if (videoId() !== (state?.id ?? null)) return void run();
    const related = document.querySelector('ytd-watch-flexy #related');
    if (state && related && document.getElementById('bn-panel')?.nextElementSibling !== related) render();
  }, 1000);
  load(DEFAULTS).then((s) => { settings = s; run(); });
})();
