/*
 * Safeguard content script: finds profanity in the page's text and hides it.
 *
 * Design notes
 * - Everything happens locally. No network requests, ever.
 * - Mask/remove edit text nodes IN PLACE (node.nodeValue). We never split
 *   nodes or wrap them in spans, because frameworks like React keep
 *   references to text nodes and break if we restructure them.
 * - Blur uses the CSS Custom Highlight API, which styles ranges without
 *   touching the DOM at all. Where it isn't available we fall back to mask.
 * - Editable areas (inputs, textareas, contenteditable) are never touched,
 *   so we can't corrupt what the user is typing.
 * - Turning the filter off restores the original text.
 */
(() => {
  'use strict';
  if (globalThis.__safeguardContentLoaded) return;
  globalThis.__safeguardContentLoaded = true;

  const ext = globalThis.browser || globalThis.chrome;
  const Settings = globalThis.SafeguardSettings;
  const { createMatcher, applySpans } = globalThis.SafeguardMatcher;
  const LISTS = globalThis.SafeguardWordlists;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'OBJECT', 'EMBED']);
  const SKIP_SELECTOR = 'script,style,noscript,template,textarea';
  const OBSERVE = { childList: true, subtree: true, characterData: true };
  const HIGHLIGHT_NAME = 'safeguard-blur';

  let settings = null;
  let matcher = null;
  let active = false;
  let mode = 'mask';
  let count = 0;
  let records = new WeakMap(); // Text -> { orig, out }
  let observedRoots = new WeakSet();
  let highlight = null;

  const observer = new MutationObserver(onMutations);

  // ---------------------------------------------------------------- helpers

  function blurSupported() {
    return typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;
  }

  function isEditable(el) {
    const v = el.getAttribute && el.getAttribute('contenteditable');
    return v !== null && v !== undefined && v !== 'false';
  }

  /** The site the user sees in the address bar (iframes follow their top page). */
  function siteHost() {
    try {
      if (window.top === window) return location.hostname;
      return window.top.location.hostname; // throws cross-origin
    } catch (_) {
      const ao = location.ancestorOrigins;
      if (ao && ao.length) {
        try { return new URL(ao[ao.length - 1]).hostname; } catch (_) { /* fall through */ }
      }
      return location.hostname;
    }
  }

  function shouldSkipParent(el) {
    if (!el) return true;
    if (el.isContentEditable) return true;
    return !!el.closest(SKIP_SELECTOR);
  }

  // ------------------------------------------------------------ processing

  function processText(node) {
    const value = node.nodeValue;
    if (!value || value.length < 2) return;
    const rec = records.get(node);
    if (rec && rec.out === value) return; // already handled (or our own write)

    const spans = matcher.find(value);
    if (!spans.length) {
      if (rec) records.delete(node);
      return;
    }

    const useBlur = mode === 'blur' && node.getRootNode() === document;
    if (useBlur) {
      for (const [a, b] of spans) {
        const r = document.createRange();
        r.setStart(node, a);
        r.setEnd(node, b);
        highlight.add(r);
      }
      records.set(node, { orig: value, out: value });
    } else {
      const out = applySpans(value, spans, mode === 'remove' ? 'remove' : 'mask');
      records.set(node, { orig: value, out });
      node.nodeValue = out;
    }
    count += spans.length;
    reportCountSoon();
  }

  function watchShadowRoot(sr) {
    if (observedRoots.has(sr)) return;
    observedRoots.add(sr);
    observer.observe(sr, OBSERVE);
    scan(sr);
  }

  /** Walk a subtree (element, document or shadow root) and filter every text node. */
  function scan(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        if (SKIP_TAGS.has(n.tagName) || isEditable(n)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n = walker.nextNode();
    while (n) {
      if (n.nodeType === Node.TEXT_NODE) processText(n);
      else if (n.shadowRoot) watchShadowRoot(n.shadowRoot);
      n = walker.nextNode();
    }
  }

  function handleNode(n) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (!shouldSkipParent(n.parentElement)) processText(n);
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      if (SKIP_TAGS.has(n.tagName) || shouldSkipParent(n)) return;
      if (n.shadowRoot) watchShadowRoot(n.shadowRoot);
      scan(n);
    }
  }

  function onMutations(mutations) {
    if (!active) return;
    for (const m of mutations) {
      if (m.type === 'characterData') handleNode(m.target);
      else for (const n of m.addedNodes) handleNode(n);
    }
    // Drop the records produced by our own edits above.
    observer.takeRecords();
    if (highlight && highlight.size > 2000) pruneHighlight();
    scheduleShadowSweep();
  }

  // A web component can attach a shadow root to an element we already
  // scanned (e.g. when customElements.define() runs late). That produces no
  // mutation we can see, so after DOM activity we look for new shadow roots,
  // at most once every 1.5 s. Idle pages cost nothing.
  let sweepTimer = 0;
  function scheduleShadowSweep() {
    if (sweepTimer || !active) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = 0;
      if (!active || !document.documentElement) return;
      sweepShadows(document.documentElement);
      observer.takeRecords();
    }, 1500);
  }

  function sweepShadows(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let el = walker.nextNode();
    while (el) {
      const sr = el.shadowRoot;
      if (sr) {
        if (observedRoots.has(sr)) sweepShadows(sr);
        else if (!SKIP_TAGS.has(el.tagName)) watchShadowRoot(sr);
      }
      el = walker.nextNode();
    }
  }

  function pruneHighlight() {
    for (const r of [...highlight]) if (!r.startContainer.isConnected) highlight.delete(r);
  }

  // --------------------------------------------------------- start / stop

  function forEachTextDeep(root, fn) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n = walker.nextNode();
    while (n) {
      if (n.nodeType === Node.TEXT_NODE) fn(n);
      else if (n.shadowRoot) forEachTextDeep(n.shadowRoot, fn);
      n = walker.nextNode();
    }
  }

  function teardown() {
    clearTimeout(sweepTimer);
    sweepTimer = 0;
    observer.disconnect();
    observedRoots = new WeakSet();
    if (highlight) highlight.clear();
    if (document.documentElement) {
      forEachTextDeep(document.documentElement, (node) => {
        const rec = records.get(node);
        if (rec && rec.out !== rec.orig && node.nodeValue === rec.out) node.nodeValue = rec.orig;
      });
    }
    records = new WeakMap();
    count = 0;
  }

  function apply() {
    teardown();
    active =
      !!settings &&
      settings.enabled &&
      document.designMode !== 'on' &&
      !Settings.isPaused(settings, siteHost());

    if (active) {
      matcher = createMatcher({
        lists: LISTS,
        languages: settings.languages,
        level: settings.level,
        customWords: settings.customWords,
        allowWords: settings.allowWords,
      });
      if (matcher.isEmpty) active = false;
    }

    if (active) {
      mode = settings.mode;
      if (mode === 'blur') {
        try {
          if (!blurSupported()) throw new Error('no highlight api');
          highlight = highlight || new Highlight();
          CSS.highlights.set(HIGHLIGHT_NAME, highlight);
        } catch (_) {
          mode = 'mask';
        }
      }
      const root = document.documentElement;
      if (root) {
        observer.observe(root, OBSERVE);
        scan(root);
        observer.takeRecords();
        scheduleShadowSweep();
      } else {
        document.addEventListener('DOMContentLoaded', apply, { once: true });
      }
    }
    reportCountNow();
  }

  // ------------------------------------------------------- badge counting

  let reportTimer = 0;
  function reportCountSoon() {
    if (reportTimer) return;
    reportTimer = setTimeout(reportCountNow, 500);
  }

  function reportCountNow() {
    clearTimeout(reportTimer);
    reportTimer = 0;
    try {
      const p = ext.runtime.sendMessage({ type: 'sg:count', count });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {
      // Extension was reloaded/updated: this old script is orphaned. Ignore.
    }
  }

  // ----------------------------------------------------------------- boot

  // Lets the popup tell "nothing to hide" apart from "script not running here".
  ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'sg:ping') sendResponse({ ok: true, active, count });
    return false;
  });

  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    Settings.load().then((s) => {
      settings = s;
      apply();
    });
  });

  Settings.load().then((s) => {
    settings = s;
    apply();
  });
})();
