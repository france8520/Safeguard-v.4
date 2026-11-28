'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { createMatcher, applySpans, parsePattern, hasSegmenter } = require('../extension/content/matcher.js');
const en = require('../extension/wordlists/en.js');
const th = require('../extension/wordlists/th.js');

const lists = { en, th };

function filter(text, opts = {}) {
  const m = createMatcher({ lists, languages: ['en', 'th'], level: 'standard', ...opts });
  return applySpans(text, m.find(text), opts.mode || 'mask');
}

function assertHidden(text, opts) {
  assert.notEqual(filter(text, opts), text, `expected something hidden in: ${text}`);
}

function assertUntouched(text, opts) {
  assert.equal(filter(text, opts), text, `expected no change in: ${text}`);
}

test('runtime has Intl.Segmenter (needed for Thai)', () => {
  assert.ok(hasSegmenter);
});

test('parsePattern understands wildcards', () => {
  assert.deepEqual(parsePattern('*Fuck*'), { word: 'fuck', kind: 'contains', thai: false, phrase: false });
  assert.equal(parsePattern('slut*').kind, 'prefix');
  assert.equal(parsePattern('*hole').kind, 'suffix');
  assert.equal(parsePattern('ควย').thai, true);
  assert.equal(parsePattern('  '), null);
  assert.equal(parsePattern('***'), null);
});

test('English: masks basic profanity, keeps length', () => {
  assert.equal(filter('What the fuck is this?'), 'What the **** is this?');
  assert.equal(filter('This is SHIT.'), 'This is ****.');
  assert.equal(filter('motherfucker'), '************');
});

test('English: catches leetspeak, accents and stretched spellings', () => {
  for (const s of ['sh1t', '$hit', '5h1t', 'a55hole', 'fuuuuuck', 'shiiiit', 'fück', 'ＦＵＣＫ', 'b1tch', '@sshole']) {
    assertHidden(s);
  }
});

test('English: leaves innocent words alone (Scunthorpe problem)', () => {
  const safe = [
    'class', 'pass', 'bass', 'assassin', 'assessment', 'Scunthorpe', 'Matsushita', 'Yamashita',
    'shiitake mushrooms', 'cocktail', 'peacock', 'Hitchcock', 'Dickens', 'niggardly', 'sniggered',
    'Nigeria', 'spice', 'therapist', 'Wankel engine', 'cucumber', 'document',
    'Room 455', 'call 1-800-555-0100', 'Hello world',
    // identity words that the old list wrongly censored
    'African', 'American', 'Asian', 'Christian', 'Jewish', 'Muslim', 'gay', 'black', 'God',
  ];
  for (const s of safe) assertUntouched(s);
});

// Found by the real-website e2e run (tests/e2e/chromium.mjs --real).
test('English: real-world false positives stay fixed', () => {
  const safe = [
    'Kurilian Bobtail, Maine Coon, Manx', 'Maine-Coon kittens', 'graduated magna cum laude',
    'Chorlton-cum-Hardy', 'retarded physeal closure', 'the French Commune of Bitche',
    'Herman I. Libshitz', 'Lipshitz', 'Moby-Dick by Melville', 'Philip K. Dick novels', 'pussy willow',
  ];
  for (const s of safe) assertUntouched(s);
  // ...but in strict mode the phrases still protect their words
  assertUntouched('graduated summa cum laude', { level: 'strict' });
  assertUntouched('Maine Coon', { level: 'strict' });
  // and the words are still hidden outside those phrases
  assertHidden('you coon');
  assertHidden('what a dick');
  assertHidden('bitches');
  assertHidden('bullshit');
});

test('English: mild words only in strict mode', () => {
  assertUntouched('damn, what the hell');
  assertHidden('damn', { level: 'strict' });
  assertHidden('what the hell', { level: 'strict' });
  assertUntouched('Hello there', { level: 'strict' });
});

test('Thai: masks whole-word profanity', () => {
  // one * per base character; vowel/tone marks are dropped (สัส -> **)
  assert.equal(filter('ไอ้สัสเอ้ย'), 'ไอ้**เอ้ย');
  assertHidden('หน้าหีมาก');
  assertHidden('แม่งเอ้ย');
  assertHidden('เชี่ยไรวะ');
  assertHidden('มันเหี้ยมาก');
  assertHidden('เหี้ยๆ');
  assertHidden('เหี้ยยยยย');
  assertHidden('สัดๆ');
  assertHidden('ควยไรเนี่ย');
  assertHidden('เย็ดแม่');
  assertHidden('ชิบหายแล้ว');
  assertHidden('อีกะหรี่');
  assertHidden('อีดอกทอง');
  assertHidden('ไอ้ควายตัวนี้');
});

test('Thai: catches slang the segmenter does not know', () => {
  assertHidden('เงี่ยนว่ะ'); // segmented as เงี่ย|นว่ะ
  assertHidden('มรึงอะ', { level: 'strict' }); // segmented as มรึ|งอะ
});

test('Thai: leaves normal words alone', () => {
  const safe = [
    'หีบสมบัติ', 'สัดส่วนของประชากร', 'สัสดีอำเภอ', 'เป็นผู้เชี่ยวชาญ', 'ฆาตกรโหดเหี้ยม',
    'แม่งานวันนี้', 'แกงกะหรี่อร่อย', 'ควายกินหญ้า', 'หมาน่ารัก', 'สาดน้ำสงกรานต์', 'กระดองเต่า',
    'มันอร่อยมาก', 'ขี้เกียจ', 'ตายแล้ว',
  ];
  for (const s of safe) assertUntouched(s);
});

test('Thai: กู/มึง are mild (strict only), and Google is never hit', () => {
  assertUntouched('กูไม่สน');
  assertHidden('กูไม่สน', { level: 'strict' });
  assertUntouched('ค้นหาด้วยกูเกิล', { level: 'strict' });
});

test('mixed Thai + English in one string', () => {
  assert.equal(filter('fuck you ไอ้สัส'), '**** you ไอ้**');
});

test('remove mode drops the word and the extra space', () => {
  assert.equal(filter('you are a fucking idiot', { mode: 'remove' }), 'you are a idiot');
  assert.equal(filter('fuck this', { mode: 'remove' }), 'this');
  assert.equal(filter('oh shit!', { mode: 'remove' }), 'oh !');
});

test('custom words, phrases and allow list', () => {
  assertHidden('this is a frak moment', { customWords: ['frak'] });
  assertHidden('just go away now', { customWords: ['go away'] });
  assertUntouched('just go awayyy', { customWords: ['go away'] });
  assertHidden('ไอ้บ้าเอ้ย', { customWords: ['ไอ้บ้า'] });
  // user un-hides a built-in word
  assertUntouched('what the fuck', { allowWords: ['fuck'] });
});

test('language toggles', () => {
  assertUntouched('ไอ้สัส', { languages: ['en'] });
  assertUntouched('fuck', { languages: ['th'] });
});

test('performance: 200 KB of text in well under a second', () => {
  const m = createMatcher({ lists, languages: ['en', 'th'], level: 'strict' });
  const chunk = 'The quick brown fox jumps over the lazy dog. สวัสดีครับ วันนี้อากาศดีมาก shit happens. ';
  const text = chunk.repeat(Math.ceil(200000 / chunk.length));
  const t0 = performance.now();
  const spans = m.find(text);
  const ms = performance.now() - t0;
  assert.ok(spans.length > 1000);
  assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
});
