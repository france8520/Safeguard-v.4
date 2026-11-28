/*
 * Settings shared by the content script, background, popup and options page.
 * Stored in storage.sync so they follow the user across devices.
 */
(function (root) {
  'use strict';

  const ext = root.browser || root.chrome;

  const MODES = ['mask', 'blur', 'remove'];
  const LEVELS = ['standard', 'strict'];
  const LANGUAGES = ['en', 'th'];

  const DEFAULTS = Object.freeze({
    enabled: true,
    mode: 'mask',
    level: 'standard',
    languages: ['en', 'th'],
    customWords: [],
    allowWords: [],
    pausedSites: [],
  });

  const MAX_LIST = 2000; // keeps us far below the 8 KB-per-item sync quota for typical words

  function cleanList(v, normalize) {
    if (!Array.isArray(v)) return [];
    const seen = new Set();
    for (const item of v) {
      if (typeof item !== 'string') continue;
      const s = normalize ? normalize(item) : item.trim();
      if (s) seen.add(s);
      if (seen.size >= MAX_LIST) break;
    }
    return [...seen];
  }

  /** "https://www.Example.com/path" or "www.example.com" -> "example.com" */
  function normalizeHost(input) {
    let h = String(input || '').trim().toLowerCase();
    if (!h) return '';
    try {
      if (h.includes('/')) h = new URL(h.includes('://') ? h : 'https://' + h).hostname;
    } catch (_) {
      return '';
    }
    return h.replace(/^www\./, '').replace(/\.$/, '');
  }

  function sanitize(raw) {
    const r = raw || {};
    return {
      enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULTS.enabled,
      mode: MODES.includes(r.mode) ? r.mode : DEFAULTS.mode,
      level: LEVELS.includes(r.level) ? r.level : DEFAULTS.level,
      languages: Array.isArray(r.languages)
        ? r.languages.filter((l) => LANGUAGES.includes(l))
        : [...DEFAULTS.languages],
      customWords: cleanList(r.customWords),
      allowWords: cleanList(r.allowWords),
      pausedSites: cleanList(r.pausedSites, normalizeHost),
    };
  }

  async function load() {
    const raw = await ext.storage.sync.get(Object.keys(DEFAULTS));
    return sanitize(raw);
  }

  async function save(patch) {
    const current = await load();
    const next = sanitize({ ...current, ...patch });
    const changed = {};
    for (const k of Object.keys(patch)) changed[k] = next[k];
    await ext.storage.sync.set(changed);
    return next;
  }

  /** Writes any missing defaults (called on install/update). */
  async function ensureDefaults() {
    const raw = await ext.storage.sync.get(Object.keys(DEFAULTS));
    const missing = {};
    for (const [k, v] of Object.entries(DEFAULTS)) if (!(k in raw)) missing[k] = v;
    if (Object.keys(missing).length) await ext.storage.sync.set(missing);
  }

  /** Pausing "example.com" also pauses "m.example.com". */
  function isPaused(settings, host) {
    const h = normalizeHost(host);
    if (!h) return false;
    return settings.pausedSites.some((p) => h === p || h.endsWith('.' + p));
  }

  function togglePaused(settings, host, paused) {
    const h = normalizeHost(host);
    const rest = settings.pausedSites.filter((p) => p !== h && !h.endsWith('.' + p));
    return paused ? [...rest, h] : rest;
  }

  root.SafeguardSettings = {
    DEFAULTS, MODES, LEVELS, LANGUAGES,
    load, save, ensureDefaults, sanitize, normalizeHost, isPaused, togglePaused,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
