// End-to-end test: launches Chromium with the REAL extension loaded (fresh,
// throwaway profile), drives it over the DevTools protocol and checks that
// pages actually get filtered. No dependencies (Node 22+ has WebSocket).
//
//   node tests/e2e/chromium.mjs            fixture page only
//   node tests/e2e/chromium.mjs --real     + a few public websites (needs internet)
//
// Browser: $CHROMIUM_PATH, else Playwright's Chromium if installed. Branded
// Google Chrome 137+ ignores --load-extension, so it can't be used here.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const EXT = join(ROOT, 'extension');
const OUT = process.env.E2E_OUT || join(ROOT, 'dist', 'e2e');
const REAL = process.argv.includes('--real');
const HEADED = process.argv.includes('--headed');

const { createMatcher } = require(join(EXT, 'content/matcher.js'));
const lists = { en: require(join(EXT, 'wordlists/en.js')), th: require(join(EXT, 'wordlists/th.js')) };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n      ${detail}` : ''}`);
}

// ------------------------------------------------------------------ browser

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || '', 'ms-playwright')
    : process.platform === 'darwin' ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright');
  if (!existsSync(base)) return null;
  const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
  for (const d of dirs) {
    for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux/chrome', 'chrome-linux64/chrome',
      'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium']) {
      const p = join(base, d, rel);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Set();
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
        else p.resolve(msg.result);
      } else for (const fn of this.listeners) fn(msg);
    };
  }
  open() { return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; }); }
  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }
  waitEvent(method, sessionId, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.listeners.delete(fn); reject(new Error(`timeout waiting for ${method}`)); }, timeout);
      const fn = (m) => {
        if (m.method === method && (!sessionId || m.sessionId === sessionId)) {
          clearTimeout(t); this.listeners.delete(fn); resolve(m.params);
        }
      };
      this.listeners.add(fn);
    });
  }
}

async function evaluate(cdp, sessionId, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

async function openPage(cdp, url, { settle = 2500, errors } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  if (errors) {
    cdp.listeners.add((m) => {
      if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
  }
  const loaded = cdp.waitEvent('Page.loadEventFired', sessionId, 45000);
  await cdp.send('Page.navigate', { url }, sessionId);
  await loaded.catch(() => {}); // slow sites: carry on with what we have
  await sleep(settle);
  return { targetId, sessionId };
}

async function screenshot(cdp, sessionId, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  return file;
}

// All visible text, including open shadow roots and same-origin iframes;
// skips code and anything editable (the extension never touches those).
const DEEP_TEXT = `(() => {
  const parts = [];
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','TEXTAREA','INPUT']);
  const walk = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) =>
      n.nodeType === 1 && (SKIP.has(n.tagName) || n.isContentEditable) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) parts.push(n.nodeValue);
      else {
        if (n.shadowRoot) walk(n.shadowRoot);
        if (n.tagName === 'IFRAME') { try { if (n.contentDocument) walk(n.contentDocument.documentElement); } catch (_) {} }
      }
    }
  };
  walk(document.documentElement);
  return parts.join('\\n');
})()`;

// --------------------------------------------------------------------- main

const exe = findChromium();
if (!exe) {
  console.error('No Chromium found. Set CHROMIUM_PATH, or run: npx playwright install chromium');
  process.exit(2);
}

const fixtureServer = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(readFileSync(join(ROOT, 'tests/e2e/fixture.html')));
});
await new Promise((r) => fixtureServer.listen(0, '127.0.0.1', r));
const FIXTURE = `http://127.0.0.1:${fixtureServer.address().port}/fixture.html`;

const profile = mkdtempSync(join(tmpdir(), 'safeguard-e2e-'));
const browser = spawn(exe, [
  `--user-data-dir=${profile}`,
  '--remote-debugging-port=0',
  `--disable-extensions-except=${EXT}`,
  `--load-extension=${EXT}`,
  ...(HEADED ? [] : ['--headless=new']),
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

async function cleanup() {
  const exited = new Promise((r) => (browser.exitCode !== null ? r() : browser.once('exit', r)));
  try { browser.kill(); } catch (_) {}
  fixtureServer.close();
  await Promise.race([exited, sleep(5000)]);
  // Chromium releases profile files a moment after exiting (Windows file locks).
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (_) {}
}

try {
  // DevTools port appears in the profile dir once the browser is up.
  let portFile = '';
  for (let i = 0; i < 100 && !portFile; i++) {
    await sleep(200);
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) portFile = readFileSync(f, 'utf8');
  }
  if (!portFile) throw new Error('browser did not start');
  const [port, path] = portFile.trim().split('\n');
  const cdp = new CDP(`ws://127.0.0.1:${port}${path}`);
  await cdp.open();
  console.log(`Chromium: ${(await cdp.send('Browser.getVersion')).product}\n`);

  // ---- extension booted?
  let sw = null;
  for (let i = 0; i < 50 && !sw; i++) {
    const { targetInfos } = await cdp.send('Target.getTargets');
    sw = targetInfos.find((t) => t.type === 'service_worker' && /^chrome-extension:\/\/[a-p]{32}\/background\.js$/.test(t.url));
    if (!sw) await sleep(200);
  }
  check('extension loads and its service worker starts', !!sw);
  if (!sw) throw new Error('extension did not load');
  const extId = new URL(sw.url).host;
  const { sessionId: swS } = await cdp.send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
  const inSW = (expr) => evaluate(cdp, swS, expr);
  // Extension APIs are bound a moment after the worker target appears.
  for (let i = 0; i < 50; i++) {
    if ((await inSW(`typeof chrome.storage === 'object' && typeof SafeguardSettings === 'object'`)) === true) break;
    await sleep(100);
  }
  const setSettings = async (obj) => { await inSW(`chrome.storage.sync.set(${JSON.stringify(obj)})`); await sleep(400); };

  let welcome = false;
  for (let i = 0; i < 30 && !welcome; i++) {
    const { targetInfos } = await cdp.send('Target.getTargets');
    welcome = targetInfos.some((t) => t.url.includes(`${extId}/options/options.html?welcome=1`));
    if (!welcome) await sleep(100);
  }
  check('welcome page opens on first install', welcome);
  const defaults = await inSW(`chrome.storage.sync.get(null)`);
  check('default settings written', defaults.enabled === true && defaults.mode === 'mask' && defaults.level === 'standard', JSON.stringify(defaults));

  // ---- fixture page
  const errors = [];
  const fx = await openPage(cdp, FIXTURE, { settle: 3800, errors });
  const q = (expr) => evaluate(cdp, fx.sessionId, expr);
  const text = (id) => q(`document.getElementById(${JSON.stringify(id)}).textContent`);

  check('English profanity masked', (await text('en')) === 'What the **** is this ****? You absolute ************.', await text('en'));
  check('innocent English words untouched', (await text('safe')) === 'The class assessment in Scunthorpe. Shiitake. Hancock. Room 455. Nigeria.', await text('safe'));
  check('Thai profanity masked', !/สัส|แม่ง|เหี้ย|เงี่ยน/.test(await text('th')), await text('th'));
  check('innocent Thai words untouched', (await text('thsafe')) === 'สัดส่วน หีบ สัสดี ผู้เชี่ยวชาญ แกงกะหรี่ แม่งาน กูเกิล ควายกินหญ้า', await text('thsafe'));
  check('mild words kept in standard mode', (await text('mild')) === 'damn, what the hell, กูไม่สน');
  check('tab title masked', (await q('document.title')) === 'What the **** is this title', await q('document.title'));
  check('textarea untouched', (await q(`document.getElementById('ta').value`)) === 'fuck in a textarea');
  check('input untouched', (await q(`document.getElementById('inp').value`)) === 'fuck in an input');
  check('contenteditable untouched', (await text('ce')) === 'fuck in contenteditable');
  check('React-style in-place update masked', (await text('rtext')) === 'react updated again: ****', await text('rtext'));
  const cm = await q(`[...document.querySelectorAll('.cm')].map(e => e.textContent)`);
  check('50 appended comments filtered', cm.length === 50 && cm.every((t) => t === 'nice post ควาย' || t === 'this is ******** ******'), cm.slice(0, 2).join(' | '));
  check('shadow DOM masked', (await q(`document.getElementById('host1').shadowRoot.textContent`)) === 'shadow says ****');
  check('late web-component shadow DOM masked', (await q(`document.getElementById('late').shadowRoot?.textContent`)) === 'late shadow ****',
    await q(`document.getElementById('late').shadowRoot?.textContent`));
  check('srcdoc iframe masked', (await q(`document.getElementById('ifr').contentDocument.body.textContent`)) === 'iframe says ****',
    await q(`document.getElementById('ifr').contentDocument.body.textContent`));
  check('no page errors', errors.length === 0, errors.join(' | '));

  // The extension has no "tabs" permission, so it can't read tab URLs (by design).
  // The fixture is the only tab with hidden words, so find it via the stored counts.
  const tabId = await inSW(`chrome.storage.session.get(null).then(all => {
    const [key] = Object.entries(all).find(([k, v]) => k.startsWith('counts:') && Object.values(v).some(n => n > 0)) || [];
    return key ? Number(key.slice(7)) : -1;
  })`);
  check('background received counts from the page', tabId > 0);
  const badge = await inSW(`chrome.action.getBadgeText({ tabId: ${tabId} })`);
  check('toolbar badge shows a count', /^\d+$/.test(badge) && Number(badge) >= 30, `badge="${badge}"`);
  const popupCount = await inSW(`chrome.storage.session.get('counts:${tabId}').then(r => Object.values(r['counts:${tabId}'] || {}).reduce((a, b) => a + b, 0))`);
  check('count stored for the popup', popupCount === Number(badge), `${popupCount} vs ${badge}`);
  await screenshot(cdp, fx.sessionId, 'fixture-mask');

  // ---- modes and toggles (settings change live, no reload)
  await setSettings({ mode: 'blur' });
  check('blur: DOM text restored to original', (await text('en')) === 'What the fuck is this shit? You absolute motherfucker.');
  const ranges = await q(`CSS.highlights.get('safeguard-blur')?.size ?? -1`);
  check('blur: highlight ranges registered (visible to the page)', ranges > 5, `ranges=${ranges}`);
  check('blur: shadow DOM falls back to mask', (await q(`document.getElementById('host1').shadowRoot.textContent`)) === 'shadow says ****');
  await screenshot(cdp, fx.sessionId, 'fixture-blur');

  await setSettings({ mode: 'remove', level: 'strict' });
  check('remove + strict', (await text('mild')) === ', what the , ไม่สน' && (await text('en')) === 'What the is this ? You absolute .',
    `${await text('mild')} / ${await text('en')}`);

  await setSettings({ mode: 'mask', level: 'standard', enabled: false });
  check('turning off restores everything', (await text('en')) === 'What the fuck is this shit? You absolute motherfucker.'
    && (await q('document.title')) === 'What the fuck is this title'
    && (await text('rtext')) === 'react updated again: shit');
  const badgeOff = await inSW(`chrome.action.getBadgeText({ tabId: ${tabId} })`);
  check('badge clears when off', badgeOff === '', `badge="${badgeOff}"`);

  await setSettings({ enabled: true, pausedSites: ['127.0.0.1'] });
  check('pausing the site leaves it untouched', (await text('en')).includes('fuck'));
  await setSettings({ pausedSites: [], customWords: ['Hancock', '*smeg*'], allowWords: ['shit'] });
  check('custom word hidden live', !(await text('safe')).includes('Hancock'), await text('safe'));
  check('allow word shown live', (await text('en')) === 'What the **** is this shit? You absolute ************.', await text('en'));
  await setSettings({ customWords: [], allowWords: [], languages: ['en'] });
  check('language toggle: Thai off', (await text('th')).includes('สัส') && (await text('en')).includes('****'));
  await setSettings({ languages: ['en', 'th'] });

  // ---- extension pages render without errors
  for (const page of ['popup/popup.html', 'options/options.html']) {
    const errs = [];
    const p = await openPage(cdp, `chrome-extension://${extId}/${page}`, { settle: 800, errors: errs });
    const filled = await evaluate(cdp, p.sessionId, `[...document.querySelectorAll('[data-i18n]')].every(e => e.textContent.trim().length > 0)`);
    check(`${page} renders, all strings translated, no errors`, filled && errs.length === 0, errs.join(' | '));
    await screenshot(cdp, p.sessionId, page.split('/')[0]);
    await cdp.send('Target.closeTarget', { targetId: p.targetId });
  }

  // ---- real websites
  if (REAL) {
    const matcher = createMatcher({ lists, languages: ['en', 'th'], level: 'standard' });
    const context = (t, [a, b]) => t.slice(Math.max(0, a - 25), b + 25).replace(/\s+/g, ' ');
    const report = [];
    const sites = [
      { url: 'https://en.wikipedia.org/wiki/Fuck', expectHits: true },
      { url: 'https://en.wikipedia.org/wiki/Scunthorpe_problem' },
      { url: 'https://en.wikipedia.org/wiki/Cat' },
      { url: 'https://th.wikipedia.org/wiki/ภาษาไทย' },
      { url: 'https://th.wikipedia.org/wiki/คำหยาบ', expectHits: true },
      { url: 'https://en.wiktionary.org/wiki/shit', expectHits: true },
      { url: 'https://www.bbc.com/news' },
      { url: 'https://pantip.com/' },
      { url: 'https://www.thairath.co.th/news/local' },
      { url: 'https://www.sanook.com/news/' },
      { url: 'https://www.khaosod.co.th/' },
    ];
    const strictMatcher = createMatcher({ lists, languages: ['en', 'th'], level: 'strict' });
    console.log('\nReal websites (standard mode):');
    for (const site of sites) {
      await setSettings({ enabled: true });
      let page;
      try {
        page = await openPage(cdp, site.url, { settle: 4000 });
      } catch (e) {
        console.log(`SKIP  ${site.url} (${e.message})`);
        continue;
      }
      const after = await evaluate(cdp, page.sessionId, DEEP_TEXT);
      const missed = matcher.find(after).map((s) => context(after, s));
      await setSettings({ enabled: false });
      const original = await evaluate(cdp, page.sessionId, DEEP_TEXT);
      const spans = matcher.find(original);
      const hidden = spans.map((s) => original.slice(s[0], s[1]));
      const tally = {};
      for (const w of hidden) tally[w] = (tally[w] || 0) + 1;
      // A few examples per word, to review false positives by eye.
      const examples = {};
      for (const s of spans) {
        const w = original.slice(s[0], s[1]).toLowerCase();
        (examples[w] ||= []).length < 3 && examples[w].push(context(original, s));
      }
      report.push({ url: site.url, chars: original.length, hidden: tally, examples, missed });
      const ok = missed.length === 0 && (!site.expectHits || hidden.length > 0);
      check(`${decodeURI(site.url)} (${original.length.toLocaleString()} chars): hid ${hidden.length}, missed ${missed.length}`, ok, missed.slice(0, 3).join(' | '));
      console.log(`      hidden words: ${Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([w, n]) => `${w}×${n}`).join(', ') || '(none)'}`);
      const strictExtra = {};
      for (const s of strictMatcher.find(original)) {
        const w = original.slice(s[0], s[1]);
        if (!tally[w]) (strictExtra[w] ||= []).length < 2 && strictExtra[w].push(context(original, s));
      }
      report[report.length - 1].strictExtra = strictExtra;
      if (Object.keys(strictExtra).length) console.log(`      strict mode would also hide: ${Object.keys(strictExtra).slice(0, 15).join(', ')}`);
      await cdp.send('Target.closeTarget', { targetId: page.targetId });
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'real-sites.json'), JSON.stringify(report, null, 2));
  }

  console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${OUT}`);
} catch (e) {
  failures++;
  console.error('ERROR', e);
} finally {
  await cleanup();
  process.exit(failures ? 1 : 0);
}
