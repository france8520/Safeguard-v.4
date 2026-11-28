(async () => {
  'use strict';
  const ext = globalThis.browser || globalThis.chrome;
  const S = globalThis.SafeguardSettings;
  const { t, localize } = globalThis.SafeguardI18n;
  const $ = (id) => document.getElementById(id);

  localize();

  // Pages where browsers never run extension content scripts.
  const BLOCKED_HOSTS = ['chromewebstore.google.com', 'chrome.google.com', 'addons.mozilla.org', 'microsoftedge.microsoft.com'];

  let settings = await S.load();
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });

  let url = null;
  try { url = tab && tab.url ? new URL(tab.url) : null; } catch (_) { url = null; }
  const supported = !!url && /^(https?|file):$/.test(url.protocol) && !BLOCKED_HOSTS.includes(url.hostname);
  const host = supported ? url.hostname : '';

  let count = 0;
  let scriptPresent = true;

  async function refreshCount() {
    if (!tab || !supported) return render();
    try {
      const r = await ext.runtime.sendMessage({ type: 'sg:getCount', tabId: tab.id });
      count = (r && r.count) || 0;
    } catch (_) { /* background asleep; keep last value */ }
    render();
  }

  async function checkScript() {
    if (!tab || !supported) return;
    try {
      const r = await ext.tabs.sendMessage(tab.id, { type: 'sg:ping' }, { frameId: 0 });
      scriptPresent = !!(r && r.ok);
    } catch (_) {
      scriptPresent = false; // tab was open before install, or file:// access is off
    }
    render();
  }

  function render() {
    const paused = !!host && S.isPaused(settings, host);

    $('enabled').checked = settings.enabled;
    $('site-host').textContent = host || '—';
    $('site-active').checked = !!host && !paused;
    $('site-active').disabled = !supported || !settings.enabled;
    $('strict').checked = settings.level === 'strict';
    for (const r of document.querySelectorAll('input[name="mode"]')) r.checked = r.value === settings.mode;

    let text;
    let off = true;
    if (!supported) text = t('unsupportedPage');
    else if (!settings.enabled) text = t('statusOff');
    else if (paused) text = t('statusPaused');
    else if (!scriptPresent) text = t('reloadHint');
    else {
      off = false;
      text = t('filteredOnPage');
      $('count').textContent = count.toLocaleString();
    }
    $('status').classList.toggle('is-off', off);
    $('status-text').textContent = text;
  }

  async function update(patch) {
    settings = await S.save(patch);
    render();
    // Give the page a moment to re-filter, then show the new count.
    setTimeout(refreshCount, 350);
  }

  $('enabled').addEventListener('change', (e) => update({ enabled: e.target.checked }));
  $('site-active').addEventListener('change', (e) =>
    update({ pausedSites: S.togglePaused(settings, host, !e.target.checked) }),
  );
  $('strict').addEventListener('change', (e) => update({ level: e.target.checked ? 'strict' : 'standard' }));
  for (const r of document.querySelectorAll('input[name="mode"]')) {
    r.addEventListener('change', (e) => e.target.checked && update({ mode: e.target.value }));
  }
  $('open-options').addEventListener('click', () => {
    ext.runtime.openOptionsPage();
    window.close();
  });

  render();
  checkScript();
  refreshCount();
})();
