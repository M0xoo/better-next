// Loads the extension into the installed Chrome with a throwaway profile and plays a video to its end.
// node test/e2e.mjs <output folder> <panel|cancel|advance|refused|ai|popup|control|trace|shots|before|after> [dark] [videoId]   (scenarios are independent: run them in parallel)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
const out = resolve(process.argv[2] || '.');
const scenario = process.argv[3] || 'panel';
const profile = mkdtempSync(join(process.argv[2] ? out : tmpdir(), 'bn-profile-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
  '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=1400,900', '--lang=en-US', 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = ''; const wait = new Map(); const logs = [];
chrome.stdio[4].on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\0')) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
    else if (m.method === 'Fetch.requestPaused') {
      // Canned search results, so the tests do not hammer YouTube. `refused` imitates its rate limit.
      const video = (videoId, title) => ({ videoRenderer: { videoId, title: { simpleText: title }, longBylineText: { simpleText: 'Test' }, lengthText: { simpleText: '18:40' } } });
      const body = scenario === 'refused' ? '<html>Sorry...' : JSON.stringify({ contents: [video('aircAruvnKk', 'Elephants at the zoo'), video('1-l_UOFi1Xw', 'A zoo tour with Karim')] });
      send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: scenario === 'refused' ? 403 : 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(body).toString('base64') }, m.sessionId).catch(() => {});
    }
    else if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; logs.push('EXC ' + (x.url || '') + ' ' + (x.exception?.description || x.text).slice(0, 200)); }
    else if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.args.map((a) => a.value ?? a.description).join(' '); if (/Better Next/.test(t)) logs.push(t); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b]); chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (n, ok, x = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', n, x); };
try {
  const ext = ['control', 'before'].includes(scenario) ? { id: 'none' } : await send('Extensions.loadUnpacked', { path: resolve(import.meta.dirname, '../better-next') });
  console.log('extension', ext.id);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, s); await send('Page.enable', {}, s);
  const dark = process.argv[4] === 'dark';
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }, s);
  if (['shots', 'before', 'after'].includes(scenario)) { // real screenshots: live data, YouTube's own dark theme
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: scenario === 'shots' ? 1 : 2, mobile: false }, s);
    if (dark) await send('Network.setCookie', { name: 'PREF', value: 'f6=400', domain: '.youtube.com', path: '/', secure: true }, s);
  } else if (scenario !== 'popup' && scenario !== 'control') await send('Fetch.enable', { patterns: [{ urlPattern: '*/youtubei/v1/search*' }] }, s);
  const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const until = async (e, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await ev(e).catch(() => 0); if (v) return v; await sleep(300); } return null; };
  const shot = async (n) => writeFileSync(join(out, n), Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, s)).data, 'base64'));
  const first = `document.querySelector('#bn-panel .bn-first')`;
  const ready = `${first} && !/Thinking/.test(document.querySelector('#bn-panel .bn-head').textContent) && ${first}.innerText`;
  const noAd = `!document.querySelector('#movie_player.ad-showing') && document.querySelector('video.html5-main-video')?.duration > 5`;

  // Ending scenarios use a 19 s video and let it finish by itself: jumping to the end makes
  // YouTube refuse playback in this automated browser, with or without the extension (see `control`).
  const START = { ai: 'UB1O30fR-EE', cancel: 'jNQXAC9IVRw', advance: 'jNQXAC9IVRw', trace: 'jNQXAC9IVRw', refused: 'jNQXAC9IVRw', shots: dark ? 'aircAruvnKk' : 'jNQXAC9IVRw' }[scenario] || process.argv[5] || '1-l_UOFi1Xw';
  const vid = `document.querySelector('video.html5-main-video')`;
  const info = () => ev(`(()=>{const v=${vid};return JSON.stringify({d:v?.duration,t:v?.currentTime,paused:v?.paused,ready:v?.readyState,seeking:v?.seeking,ad:!!document.querySelector('.ad-showing'),state:document.getElementById('movie_player')?.getPlayerState?.(),err:document.querySelector('.ytp-error')?.innerText,q:location.search})})()`);
  const seek = (left) => ev(`(()=>{const p=document.getElementById('movie_player');p.seekTo(p.getDuration()-${left},true);p.playVideo()})()`);
  const click = (root, text) => ev(`[...document.querySelectorAll('${root} button')].find(b=>b.textContent==='${text}')?.click()`);
  const overlay = `document.querySelector('#bn-overlay')?.innerText`;
  if (scenario === 'popup') {
    await send('Page.navigate', { url: `chrome-extension://${ext.id}/popup.html` }, s);
    await until(`!/Checking/.test(document.getElementById('status').textContent)`, 8000);
    const text = await ev(`document.body.innerText`);
    check('popup reports AI status', !/Checking/.test(text), JSON.stringify(text));
    console.log(await ev(`LanguageModel.availability().catch(e=>String(e))`));
    await shot('popup.png');
  } else {
    await send('Page.navigate', { url: `https://www.youtube.com/watch?v=${START}` }, s);
    // Fresh profiles get the cookie prompt, which pauses the video. Decline it.
    const consent = `[...document.querySelectorAll('ytd-consent-bump-v2-lightbox button')].find(b=>/Reject all/.test(b.innerText))`;
    if (await until(consent, 6000)) { await ev(`${consent}.click()`); await sleep(1500); }
    if (scenario === 'ai') {
      // Stand-in for the on-device model: always picks number 3. Tests the hand-off, not the model.
      const { targetInfos } = await send('Target.getTargets');
      const sw = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(ext.id));
      const { sessionId: w } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
      await send('Runtime.evaluate', { expression: `Object.defineProperty(globalThis,'LanguageModel',{configurable:true,value:{availability:async()=>'available',create:async()=>({prompt:async(p)=>{globalThis.__prompt=p;return '{"number":3,"reason":"STUB REASON"}'},destroy(){}})}})` }, w);
      await send('Page.reload', {}, s); await sleep(2500);
      const text = await until(ready, 25000);
      const prompt = (await send('Runtime.evaluate', { expression: 'globalThis.__prompt', returnByValue: true }, w)).result.value;
      console.log(prompt);
      const third = prompt?.match(/^3\. "(.+)" by /m)?.[1];
      check('AI choice becomes the pick', !!third && text?.includes(third) && text.includes('STUB REASON'), JSON.stringify(text));
      await shot('ai.png');
    }
    if (scenario === 'before' || scenario === 'after') { // same video without and with the extension
      if (scenario === 'after') console.log(await until(ready, 25000));
      await until(`${noAd} && ${vid}.currentTime > 1`, 25000); await sleep(3000);
      console.log('sidebar:', JSON.stringify(await ev(`[...document.querySelectorAll('#related yt-lockup-view-model h3')].slice(0,4).map(e=>e.innerText)`)));
      await shot(`${scenario}-${START}-side.png`);
      if (await ev(`${vid}.duration < 60`)) {
        await ev(`document.getElementById('movie_player').seekTo(0,true)`);
        const o = await until(scenario === 'after' ? overlay : `(()=>{const e=document.querySelector('.ytp-autonav-endscreen-countdown-overlay');return e?.offsetParent&&e.innerText})()`, 30000);
        console.log('countdown:', JSON.stringify(o)); await sleep(1200); await shot(`${scenario}-${START}-end.png`);
      }
      throw Object.assign(new Error('done'), { done: true });
    }
    if (scenario === 'shots') {
      console.log(await until(ready, 25000));
      if (dark) { await until(`${noAd} && ${vid}.currentTime > 4`, 20000); await sleep(3500); await shot('shot-dark.png'); }
      else { await ev(`document.getElementById('movie_player').seekTo(0,true)`); console.log(await until(overlay, 30000)); await sleep(1500); await shot('shot-countdown.png'); }
      throw Object.assign(new Error('done'), { done: true });
    }
    if (scenario === 'control') {
      await until(`${noAd} && ${vid}.currentTime > 0.5 && !${vid}.paused`, 15000);
      console.log('before jump', await info()); await seek(5); await sleep(12000);
      console.log('after jump ', await info());
      throw new Error('control finished (informational)');
    }
    if (scenario === 'refused') {
      const text = await until(`/refusing searches/.test(document.getElementById('bn-panel')?.innerText) && document.getElementById('bn-panel').innerText`, 20000);
      check('panel explains when YouTube refuses searches', !!text, JSON.stringify(text)); await shot('refused.png');
      const moved = await until(`location.search !== '?v=${START}' && location.search`, 40000);
      check('YouTube autoplay still works when there is no pick', !!moved, moved);
      throw Object.assign(new Error('done'), { done: true });
    }
    const pick = await until(ready, 25000);
    check('panel shows a pick', !!pick, JSON.stringify(pick));
    const href = await ev(`${first}?.getAttribute('href')`);
    if (scenario === 'panel') {
      check('panel sits above the sidebar', await ev(`document.getElementById('bn-panel')?.nextElementSibling?.id === 'related'`));
      if (dark) await ev(`document.documentElement.setAttribute('dark','')`);
      await sleep(1500); await shot(dark ? 'panel-dark.png' : 'panel.png');
      console.log('colours', await ev(`JSON.stringify([...document.querySelectorAll('#bn-panel, #bn-panel .bn-title, #bn-panel .bn-sub, #bn-panel button')].slice(0,5).map(e=>{const c=getComputedStyle(e);return [e.className||e.id,c.color,c.backgroundColor]}))`));
      await click('#bn-panel', 'Not this one');
      const after = await ev(`${first}.getAttribute('href')`);
      check('"Not this one" changes the pick', href !== after, `${href} -> ${after}`);
    }
    if (scenario === 'trace') {
      await ev(`(()=>{window.__l=[];const t0=performance.now();for(const n of ['pause','play','ended','seeking','emptied'])window.addEventListener(n,e=>e.target.classList?.contains('html5-main-video')&&__l.push([Math.round(performance.now()-t0),n,e.target.currentTime]),true)})()`);
      await until(overlay, 30000);
      for (let i = 0; i < 9; i++) {
        console.log(await ev(`JSON.stringify({s:document.getElementById('movie_player').getPlayerState(),t:${vid}.currentTime,ended:${vid}.ended,paused:${vid}.paused,q:location.search,bn:!!document.querySelector('#bn-overlay'),yt:[...document.querySelectorAll('[class*=autonav-endscreen],.ytp-upnext,.html5-endscreen')].filter(e=>e.offsetParent&&e.id!=='movie_player').map(e=>e.className.slice(0,60)).slice(0,4)})`));
        if (i === 1) await click('#bn-overlay', 'Cancel');
        await sleep(1200);
      }
      console.log(JSON.stringify(await ev(`window.__l`)));
    }
    if (scenario === 'cancel' || scenario === 'advance') {
      await ev(`document.getElementById('movie_player').seekTo(0,true)`); // the video is short: start it over
      check('video is playing', !!(await until(`${noAd} && ${vid}.currentTime > 0.5 && !${vid}.paused`, 20000)), await info());
      await ev(`window.__sameDocument = true`);
      const o = await until(overlay, 30000);
      check('countdown appears at the end', !!o, JSON.stringify(o)); await shot(`${scenario}.png`);
      if (scenario === 'cancel') {
        await click('#bn-overlay', 'Cancel'); await sleep(10000);
        check('Cancel stays on the video', (await ev(`location.search`)) === `?v=${START}` && !(await ev(overlay)));
        await ev(`document.getElementById('movie_player').seekTo(10,true)`); await ev(`document.getElementById('movie_player').playVideo()`);
        check('countdown returns after rewinding', !!(await until(overlay, 15000)));
      }
      if (scenario === 'advance') {
        const url = await until(`location.search !== '?v=${START}' && location.search`, 14000);
        check('countdown plays our pick', !!url && href.endsWith(url), url);
        console.log('no full reload:', await ev(`!!window.__sameDocument`));
        const next = await until(`(${ready}) !== ${JSON.stringify(pick)} && (${ready})`, 20000);
        check('a new pick is made for the next video', !!next && next !== pick, JSON.stringify(next));
        check('new video plays', !!(await until(`${vid}.currentTime > 0.5 && !${vid}.paused`, 12000)), await info());
        await shot('next.png');
      }
    }
  }
} catch (e) { if (!e.done) { failed++; console.log('ERROR', e.message); } }
console.log('logs', logs.slice(0, 12));
chrome.kill(); await sleep(1500); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
process.exit(failed ? 1 : 0);
