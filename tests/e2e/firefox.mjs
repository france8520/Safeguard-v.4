// End-to-end test in Firefox: installs the extension as a temporary add-on
// via WebDriver BiDi (Firefox 138+), in a throwaway profile, and checks the
// fixture page. No dependencies.
//
//   node tests/e2e/firefox.mjs [--headed]
//
// Browser: $FIREFOX_PATH, else the standard install location.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const EXT = join(ROOT, 'extension');
const OUT = process.env.E2E_OUT || join(ROOT, 'dist', 'e2e');
const HEADED = process.argv.includes('--headed');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n      ${detail}` : ''}`);
}

function findFirefox() {
  if (process.env.FIREFOX_PATH) return process.env.FIREFOX_PATH;
  const candidates = process.platform === 'win32'
    ? [join(process.env.ProgramFiles || 'C:\\Program Files', 'Mozilla Firefox', 'firefox.exe')]
    : process.platform === 'darwin' ? ['/Applications/Firefox.app/Contents/MacOS/firefox'] : ['/usr/bin/firefox', '/snap/bin/firefox'];
  return candidates.find(existsSync) || null;
}

class BiDi {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    this.pending = new Map();
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.type === 'error') p.reject(new Error(`${p.method}: ${msg.error} ${msg.message}`));
        else p.resolve(msg.result);
      }
    };
  }
  open() { return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; }); }
  send(method, params = {}) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }
}

const exe = findFirefox();
if (!exe) { console.error('Firefox not found. Set FIREFOX_PATH.'); process.exit(2); }

const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(readFileSync(join(ROOT, 'tests/e2e/fixture.html')));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const FIXTURE = `http://127.0.0.1:${server.address().port}/fixture.html`;

const profile = mkdtempSync(join(tmpdir(), 'safeguard-ff-'));
writeFileSync(join(profile, 'user.js'), [
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
  'user_pref("browser.startup.homepage_override.mstone", "ignore");',
].join('\n'));

// Firefox on Windows doesn't print its BiDi address to a pipe, so pick a free
// port ourselves and poll until the WebSocket accepts connections.
const port = await new Promise((r) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); });
});
// MOZ_REMOTE_ALLOW_SYSTEM_ACCESS lets the test run code in the extension's own
// moz-extension:// page (to change settings). Only for this throwaway instance.
const ff = spawn(exe, [`--remote-debugging-port=${port}`, '--profile', profile, '--no-remote', ...(HEADED ? [] : ['--headless']), 'about:blank'],
  { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });

async function cleanup() {
  try { ff.kill(); } catch (_) {}
  // firefox.exe may hand off to child processes; make sure they all exit.
  if (process.platform === 'win32') {
    spawn('powershell', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='firefox.exe'" | Where-Object { $_.CommandLine -like '*${profile.split(/[\\/]/).pop()}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore' });
  }
  server.close();
  await sleep(2000);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (_) {}
}

try {
  let bidi = null;
  for (let i = 0; i < 60 && !bidi; i++) {
    await sleep(500);
    const b = new BiDi(`ws://127.0.0.1:${port}/session`);
    try { await b.open(); bidi = b; } catch (_) { /* not up yet */ }
  }
  if (!bidi) throw new Error('Firefox did not start');
  const session = await bidi.send('session.new', { capabilities: {} });
  console.log(`Firefox: ${session.capabilities.browserVersion}\n`);

  const evalIn = async (context, expr) => {
    const r = await bidi.send('script.evaluate', {
      expression: `(async () => JSON.stringify(await (${expr})))()`,
      target: { context }, awaitPromise: true, resultOwnership: 'none',
    });
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
    return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
  };
  const shot = async (context, name) => {
    const { data } = await bidi.send('browsingContext.captureScreenshot', { context });
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  };

  const { extension } = await bidi.send('webExtension.install', { extensionData: { type: 'path', path: EXT } });
  check('temporary add-on installs', !!extension, extension);

  // The welcome tab tells us the extension's moz-extension:// origin.
  let extCtx = null;
  for (let i = 0; i < 50 && !extCtx; i++) {
    const { contexts } = await bidi.send('browsingContext.getTree', {});
    extCtx = contexts.find((c) => c.url.startsWith('moz-extension://') && c.url.includes('options.html?welcome=1'));
    if (!extCtx) await sleep(200);
  }
  check('welcome page opens on first install', !!extCtx);
  if (!extCtx) throw new Error('no extension page to drive settings from');
  const setSettings = async (obj) => { await evalIn(extCtx.context, `browser.storage.sync.set(${JSON.stringify(obj)})`); await sleep(500); };
  const optionsOk = await evalIn(extCtx.context, `[...document.querySelectorAll('[data-i18n]')].every(e => e.textContent.trim())`);
  check('options page renders with all strings', optionsOk === true);

  const { context: page } = await bidi.send('browsingContext.create', { type: 'tab' });
  await bidi.send('browsingContext.navigate', { context: page, url: FIXTURE, wait: 'complete' });
  await sleep(3800);
  const text = (id) => evalIn(page, `document.getElementById(${JSON.stringify(id)}).textContent`);
  const q = (expr) => evalIn(page, expr);

  check('English profanity masked', (await text('en')) === 'What the **** is this ****? You absolute ************.', await text('en'));
  check('innocent English words untouched', (await text('safe')) === 'The class assessment in Scunthorpe. Shiitake. Hancock. Room 455. Nigeria.', await text('safe'));
  check('Thai profanity masked (Firefox segmenter)', !/สัส|แม่ง|เหี้ย|เงี่ยน/.test(await text('th')), await text('th'));
  check('innocent Thai words untouched (Firefox segmenter)', (await text('thsafe')) === 'สัดส่วน หีบ สัสดี ผู้เชี่ยวชาญ แกงกะหรี่ แม่งาน กูเกิล ควายกินหญ้า', await text('thsafe'));
  check('tab title masked', (await q('document.title')) === 'What the **** is this title', await q('document.title'));
  check('textarea / input / contenteditable untouched',
    (await q(`document.getElementById('ta').value`)) === 'fuck in a textarea'
    && (await q(`document.getElementById('inp').value`)) === 'fuck in an input'
    && (await text('ce')) === 'fuck in contenteditable');
  check('React-style in-place update masked', (await text('rtext')) === 'react updated again: ****', await text('rtext'));
  const cm = await q(`[...document.querySelectorAll('.cm')].map(e => e.textContent)`);
  check('50 appended comments filtered', cm.length === 50 && cm.every((t) => t === 'nice post ควาย' || t === 'this is ******** ******'), cm.slice(0, 2).join(' | '));
  check('shadow DOM masked', (await q(`document.getElementById('host1').shadowRoot.textContent`)) === 'shadow says ****');
  check('late web-component shadow DOM masked', (await q(`document.getElementById('late').shadowRoot?.textContent`)) === 'late shadow ****',
    await q(`document.getElementById('late').shadowRoot?.textContent`));
  check('srcdoc iframe masked', (await q(`document.getElementById('ifr').contentDocument.body.textContent`)) === 'iframe says ****',
    await q(`document.getElementById('ifr').contentDocument.body.textContent`));

  const counts = await evalIn(extCtx.context, `browser.storage.session.get(null)`);
  const tabTotals = Object.entries(counts).filter(([k]) => k.startsWith('counts:')).map(([, v]) => Object.values(v).reduce((a, b) => a + b, 0));
  check('background received counts (badge)', tabTotals.some((n) => n >= 30), JSON.stringify(counts));
  await shot(page, 'firefox-mask');

  await setSettings({ mode: 'blur' });
  const enBlur = await text('en');
  check('blur: page text left intact (highlight API used, no fallback to mask)', enBlur === 'What the fuck is this shit? You absolute motherfucker.', enBlur);
  await shot(page, 'firefox-blur');

  await setSettings({ mode: 'remove', level: 'strict' });
  check('remove + strict', (await text('mild')) === ', what the , ไม่สน', await text('mild'));

  await setSettings({ mode: 'mask', level: 'standard', enabled: false });
  check('turning off restores everything', (await text('en')) === 'What the fuck is this shit? You absolute motherfucker.'
    && (await q('document.title')) === 'What the fuck is this title');

  await setSettings({ enabled: true, pausedSites: ['127.0.0.1'] });
  check('pausing the site leaves it untouched', (await text('en')).includes('fuck'));
  await setSettings({ pausedSites: [], customWords: ['Hancock'] });
  check('custom word hidden live', !(await text('safe')).includes('Hancock'), await text('safe'));

  console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${OUT}`);
} catch (e) {
  failures++;
  console.error('ERROR', e);
} finally {
  await cleanup();
  process.exit(failures ? 1 : 0);
}
