/*
 * Minimal fake of the extension APIs Safeguard uses, so the real content
 * script / popup / options code can run in a normal web page for testing.
 * Dev-only: never shipped in the extension.
 */
(function () {
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang') || 'en';
  const sync = {};
  const session = {};
  const changeListeners = [];
  const messageLog = (window.__sgMessages = []);

  let messages = {};
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', `/extension/_locales/${lang}/messages.json`, false);
    xhr.send();
    messages = JSON.parse(xhr.responseText);
  } catch (_) { /* untranslated is fine */ }

  function area(obj) {
    return {
      async get(keys) {
        const ks = keys == null ? Object.keys(obj) : Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of ks) if (k in obj) out[k] = structuredClone(obj[k]);
        return out;
      },
      async set(items) {
        const changes = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { oldValue: obj[k], newValue: v };
          obj[k] = structuredClone(v);
        }
        if (obj === sync) setTimeout(() => changeListeners.forEach((fn) => fn(changes, 'sync')));
      },
      async remove(k) { delete obj[k]; },
    };
  }

  window.chrome = {
    storage: { sync: area(sync), session: area(session), onChanged: { addListener: (fn) => changeListeners.push(fn) } },
    runtime: {
      async sendMessage(msg) {
        messageLog.push(msg);
        if (msg.type === 'sg:getCount') return { count: window.__sgFakeCount || 12 };
      },
      onMessage: { addListener() {} },
      getManifest: () => ({ version: '2.0.0' }),
      getURL: (p) => '/extension/' + p,
      openOptionsPage() {},
    },
    tabs: {
      async query() { return [{ id: 1, url: params.get('tabUrl') || 'https://www.example.com/post/1' }]; },
      async sendMessage() { return { ok: true }; },
    },
    i18n: {
      getMessage: (k) => (messages[k] && messages[k].message) || '',
      getUILanguage: () => lang,
    },
  };
  window.__sgSync = sync;
})();
