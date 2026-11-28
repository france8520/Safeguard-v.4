/*
 * Background (Chrome: service worker, Firefox: event page).
 * Only two jobs: write default settings on install, and keep the toolbar
 * badge showing how many words were hidden on the current tab.
 */
if (typeof importScripts === 'function' && !globalThis.SafeguardSettings) {
  importScripts('shared/settings.js');
}

const ext = globalThis.browser || globalThis.chrome;
const Settings = globalThis.SafeguardSettings;

// Counts live in storage.session so they survive the service worker sleeping.
const countsKey = (tabId) => `counts:${tabId}`;

async function getCounts(tabId) {
  const key = countsKey(tabId);
  const res = await ext.storage.session.get(key);
  return res[key] || {};
}

// Several frames report at once; serialize read-modify-write per tab.
const queues = new Map();
function enqueue(tabId, fn) {
  const next = (queues.get(tabId) || Promise.resolve()).then(fn, fn);
  queues.set(tabId, next);
  next.finally(() => {
    if (queues.get(tabId) === next) queues.delete(tabId);
  });
  return next;
}

function totalOf(counts) {
  return Object.values(counts).reduce((a, b) => a + b, 0);
}

async function setBadge(tabId, total) {
  const text = total <= 0 ? '' : total > 999 ? '999+' : String(total);
  try {
    await ext.action.setBadgeText({ tabId, text });
  } catch (_) {
    // Tab closed in the meantime.
  }
}

ext.runtime.onInstalled.addListener(async ({ reason }) => {
  await Settings.ensureDefaults();
  if (reason === 'install') {
    ext.tabs.create({ url: ext.runtime.getURL('options/options.html?welcome=1') });
  }
});

ext.action.setBadgeBackgroundColor({ color: '#272D36' });
if (ext.action.setBadgeTextColor) ext.action.setBadgeTextColor({ color: '#FFFFFF' });

ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  if (msg.type === 'sg:count' && sender.tab && typeof msg.count === 'number') {
    const tabId = sender.tab.id;
    const frameId = sender.frameId || 0;
    enqueue(tabId, async () => {
      const counts = await getCounts(tabId);
      counts[frameId] = Math.max(0, msg.count | 0);
      await ext.storage.session.set({ [countsKey(tabId)]: counts });
      await setBadge(tabId, totalOf(counts));
    });
    return false;
  }

  if (msg.type === 'sg:getCount' && typeof msg.tabId === 'number') {
    getCounts(msg.tabId).then((counts) => sendResponse({ count: totalOf(counts) }));
    return true; // async response
  }

  return false;
});

// New page in the tab: forget the old page's counts.
ext.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading') {
    enqueue(tabId, async () => {
      await ext.storage.session.remove(countsKey(tabId));
      await setBadge(tabId, 0);
    });
  }
});

ext.tabs.onRemoved.addListener((tabId) => {
  enqueue(tabId, () => ext.storage.session.remove(countsKey(tabId)));
});
