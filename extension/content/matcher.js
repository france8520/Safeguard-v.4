/*
 * Safeguard matcher: pure text logic, no DOM and no browser APIs.
 * Loaded as a content script (sets globalThis.SafeguardMatcher) and
 * required directly by the Node tests in /tests.
 */
(function (root) {
  'use strict';

  const THAI_CHAR = /[฀-๿]/;
  const THAI_REPEAT = 'ๆ'; // ๆ
  // A "Latin" token: letters, marks, digits and the leetspeak symbols @ and $,
  // but never Thai characters (Thai is handled by the segmenter path).
  const TOKEN_RE = /(?:(?![฀-๿])[\p{L}\p{M}\p{N}@$])+/gu;
  const HAS_LETTER = /\p{L}/u;
  const LEET_CHARS = /[013457@$]/;
  const LEET_MAP = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
  const LONG_RUN = /(.)\1\1/u;
  const ANY_RUN = /(.)\1+/gu;
  const MARK = /\p{M}/u;
  const SPACE = /\s/;

  const segmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('th', { granularity: 'word' })
      : null;

  function normalizeLatin(s) {
    return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function deLeet(s) {
    let out = '';
    for (const ch of s) out += LEET_MAP[ch] || ch;
    return out;
  }

  function collapseRuns(s) {
    return s.replace(ANY_RUN, '$1');
  }

  /** "*word*" -> { word, kind: 'contains' } etc. Returns null for blanks. */
  function parsePattern(raw) {
    let p = String(raw == null ? '' : raw).trim();
    if (!p) return null;
    const lead = p.startsWith('*');
    const trail = p.endsWith('*');
    p = p.replace(/^\*+|\*+$/g, '').trim();
    if (!p) return null;
    const kind = lead && trail ? 'contains' : lead ? 'suffix' : trail ? 'prefix' : 'exact';
    const thai = THAI_CHAR.test(p);
    const phrase = !thai && /\s/.test(p);
    return { word: thai ? p : normalizeLatin(p).replace(/\s+/g, ' '), kind, thai, phrase };
  }

  /** Index of Latin patterns, checked against one normalized token. */
  class LatinIndex {
    constructor(patterns, transform) {
      this.exact = new Set();
      this.contains = [];
      this.prefix = [];
      this.suffix = [];
      for (const p of patterns) {
        const w = transform ? transform(p.word) : p.word;
        if (p.kind === 'exact') this.exact.add(w);
        else this[p.kind].push(w);
      }
      this.size = this.exact.size + this.contains.length + this.prefix.length + this.suffix.length;
    }

    has(s) {
      if (this.exact.has(s)) return true;
      for (const w of this.contains) if (s.includes(w)) return true;
      for (const w of this.prefix) if (s.startsWith(w)) return true;
      for (const w of this.suffix) if (s.endsWith(w)) return true;
      return false;
    }
  }

  /** Word boundaries in Thai (or mixed) text, from the ICU word segmenter. */
  function thaiBoundaries(text) {
    if (!segmenter) return null;
    const b = new Set([0, text.length]);
    for (const s of segmenter.segment(text)) {
      b.add(s.index);
      b.add(s.index + s.segment.length);
    }
    // "เหี้ยๆ" is one segment; treat ๆ as its own word.
    for (let i = text.indexOf(THAI_REPEAT); i !== -1; i = text.indexOf(THAI_REPEAT, i + 1)) {
      b.add(i);
      b.add(i + 1);
    }
    // Stretched words ("แม่งงงง", "สัสสสส"): allow a boundary after the first
    // character of any run of repeated characters.
    ANY_RUN.lastIndex = 0;
    for (const m of text.matchAll(ANY_RUN)) b.add(m.index + 1);
    return b;
  }

  function aligned(kind, start, end, bounds) {
    if (!bounds) return true; // no segmenter: plain substring matching
    if (kind === 'exact') return bounds.has(start) && bounds.has(end);
    if (kind === 'prefix') return bounds.has(start);
    if (kind === 'suffix') return bounds.has(end);
    return true;
  }

  function occurrences(text, word, cb) {
    for (let i = text.indexOf(word); i !== -1; i = text.indexOf(word, i + 1)) cb(i, i + word.length);
  }

  /**
   * One case-insensitive regex for a list of multi-word phrases. Words may be
   * separated by any spaces or hyphens ("Moby Dick" matches "Moby-Dick").
   */
  function phraseRegex(phrases) {
    if (!phrases.length) return null;
    const alts = phrases
      .map((p) => p.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\-\\u2010-\\u2015]+'))
      .sort((a, b) => b.length - a.length);
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  }

  function mergeSpans(spans) {
    if (spans.length < 2) return spans;
    spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const out = [spans[0]];
    for (let i = 1; i < spans.length; i++) {
      const last = out[out.length - 1];
      const cur = spans[i];
      if (cur[0] < last[1]) last[1] = Math.max(last[1], cur[1]);
      else out.push(cur);
    }
    return out;
  }

  class Matcher {
    /**
     * @param {string[]} blockPatterns words/patterns to hide
     * @param {string[]} allowPatterns words/patterns that must never be hidden
     */
    constructor(blockPatterns, allowPatterns) {
      const block = blockPatterns.map(parsePattern).filter(Boolean);
      const allow = allowPatterns.map(parsePattern).filter(Boolean);

      const latin = block.filter((p) => !p.thai && !p.phrase);
      this.latin = new LatinIndex(latin);
      this.latinStretched = new LatinIndex(latin, collapseRuns);
      this.latinAllow = new LatinIndex(allow.filter((p) => !p.thai && !p.phrase));
      // Multi-word entries: "go away" to hide, "maine coon" / "magna cum laude" to protect.
      this.phraseRe = phraseRegex(block.filter((p) => p.phrase).map((p) => p.word));
      this.allowPhraseRe = phraseRegex(allow.filter((p) => p.phrase).map((p) => p.word));

      this.thai = block.filter((p) => p.thai);
      this.thaiAllow = allow.filter((p) => p.thai);
    }

    get isEmpty() {
      return !this.latin.size && !this.phraseRe && !this.thai.length;
    }

    latinTokenHits(token) {
      const base = normalizeLatin(token);
      if (this.latinAllow.has(base)) return false;
      const forms = [base];
      // Only undo leetspeak when there is at least one real letter, so that
      // numbers like "455" never turn into words.
      if (LEET_CHARS.test(base) && HAS_LETTER.test(base)) {
        const d = deLeet(base);
        if (d !== base) forms.push(d);
        if (base[0] === '@' && base.length > 1) forms.push(deLeet(base.slice(1)));
      }
      for (const f of forms) {
        if (f !== base && this.latinAllow.has(f)) continue;
        if (this.latin.has(f)) return true;
        if (LONG_RUN.test(f) && this.latinStretched.has(collapseRuns(f))) return true;
      }
      return false;
    }

    /** @returns {Array<[number, number]>} sorted, non-overlapping [start, end) spans */
    find(text) {
      if (!text) return [];
      const spans = [];

      if (this.latin.size) {
        for (const m of text.matchAll(TOKEN_RE)) {
          if (this.latinTokenHits(m[0])) spans.push([m.index, m.index + m[0].length]);
        }
      }

      if (this.phraseRe) {
        for (const m of text.matchAll(this.phraseRe)) spans.push([m.index, m.index + m[0].length]);
      }

      // Drop Latin hits that sit inside a protected phrase ("Maine Coon").
      if (this.allowPhraseRe && spans.length) {
        const safe = [];
        for (const m of text.matchAll(this.allowPhraseRe)) safe.push([m.index, m.index + m[0].length]);
        if (safe.length) {
          for (let i = spans.length - 1; i >= 0; i--) {
            const [a, b] = spans[i];
            if (safe.some(([x, y]) => x <= a && b <= y)) spans.splice(i, 1);
          }
        }
      }

      if (this.thai.length && THAI_CHAR.test(text)) {
        const bounds = thaiBoundaries(text);
        const allowed = [];
        for (const p of this.thaiAllow) {
          occurrences(text, p.word, (a, b) => {
            if (aligned(p.kind, a, b, bounds)) allowed.push([a, b]);
          });
        }
        for (const p of this.thai) {
          occurrences(text, p.word, (a, b) => {
            if (!aligned(p.kind, a, b, bounds)) return;
            if (allowed.some(([x, y]) => x <= a && b <= y)) return;
            spans.push([a, b]);
          });
        }
      }

      return mergeSpans(spans);
    }
  }

  /** "fuck" -> "****", "เหี้ย" -> "***" (Thai vowel/tone marks are dropped). */
  function maskOf(s) {
    let out = '';
    for (const ch of s) if (!MARK.test(ch)) out += '*';
    return out || '*';
  }

  /**
   * @param {string} text
   * @param {Array<[number, number]>} spans from Matcher#find
   * @param {'mask'|'remove'} mode
   */
  function applySpans(text, spans, mode) {
    let out = '';
    let last = 0;
    for (const [a, b] of spans) {
      if (a < last) continue;
      out += text.slice(last, a);
      last = b;
      if (mode === 'remove') {
        // "you are a fucking idiot" -> "you are a idiot", not "a  idiot"
        if ((out === '' || SPACE.test(out[out.length - 1])) && SPACE.test(text[b] || '')) last = b + 1;
      } else {
        out += maskOf(text.slice(a, b));
      }
    }
    return out + text.slice(last);
  }

  /**
   * Build a matcher from settings.
   * @param {{lists: object, languages: string[], level: string, customWords?: string[], allowWords?: string[]}} o
   */
  function createMatcher(o) {
    const block = [];
    const allow = [];
    for (const lang of o.languages || []) {
      const l = o.lists && o.lists[lang];
      if (!l) continue;
      block.push(...(l.strong || []));
      if (o.level === 'strict') block.push(...(l.mild || []));
      allow.push(...(l.allow || []));
    }
    block.push(...(o.customWords || []));
    allow.push(...(o.allowWords || []));
    return new Matcher(block, allow);
  }

  const api = { createMatcher, applySpans, parsePattern, Matcher, hasSegmenter: !!segmenter };
  root.SafeguardMatcher = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
