(async () => {
  'use strict';
  const ext = globalThis.browser || globalThis.chrome;
  const S = globalThis.SafeguardSettings;
  const { t, localize } = globalThis.SafeguardI18n;
  const $ = (id) => document.getElementById(id);

  localize();
  document.title = t('optionsTitle');
  $('version').textContent = 'v' + ext.runtime.getManifest().version;
  if (new URLSearchParams(location.search).has('welcome')) $('welcome').hidden = false;

  const lines = (el) => el.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const dirty = new Set(); // textareas with edits not yet saved

  function render(s) {
    $('enabled').checked = s.enabled;
    $('strict').checked = s.level === 'strict';
    for (const r of document.querySelectorAll('input[name="mode"]')) r.checked = r.value === s.mode;
    for (const c of document.querySelectorAll('input[name="lang"]')) c.checked = s.languages.includes(c.value);
    // Never clobber a textarea the user is typing in or hasn't saved yet.
    const fill = (el, list) => {
      if (document.activeElement !== el && !dirty.has(el.id)) el.value = list.join('\n');
    };
    fill($('custom-words'), s.customWords);
    fill($('allow-words'), s.allowWords);
    fill($('paused-sites'), s.pausedSites);
  }

  let stateTimer = 0;
  async function save(patch) {
    $('save-state').textContent = t('saving');
    await S.save(patch);
    clearTimeout(stateTimer);
    $('save-state').textContent = '✓ ' + t('saved');
    stateTimer = setTimeout(() => ($('save-state').textContent = ''), 2000);
  }

  // Instant controls
  $('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
  $('strict').addEventListener('change', (e) => save({ level: e.target.checked ? 'strict' : 'standard' }));
  for (const r of document.querySelectorAll('input[name="mode"]')) {
    r.addEventListener('change', (e) => e.target.checked && save({ mode: e.target.value }));
  }
  for (const c of document.querySelectorAll('input[name="lang"]')) {
    c.addEventListener('change', () => {
      const languages = [...document.querySelectorAll('input[name="lang"]:checked')].map((x) => x.value);
      save({ languages });
    });
  }

  // Text areas: save shortly after typing stops, and on blur.
  const areas = { 'custom-words': 'customWords', 'allow-words': 'allowWords', 'paused-sites': 'pausedSites' };
  for (const [id, key] of Object.entries(areas)) {
    let timer = 0;
    const commit = async () => {
      clearTimeout(timer);
      if (!dirty.has(id)) return;
      await save({ [key]: lines($(id)) });
      dirty.delete(id);
    };
    $(id).addEventListener('input', () => {
      dirty.add(id);
      clearTimeout(timer);
      timer = setTimeout(commit, 700);
    });
    $(id).addEventListener('change', commit);
  }

  render(await S.load());

  // Stay in sync with the popup and other devices.
  ext.storage.onChanged.addListener((_changes, area) => {
    if (area === 'sync') S.load().then(render);
  });
})();
