# Safeguard

**A free, open-source profanity filter for Thai and English. Runs 100% on your device.**

Safeguard hides swear words and slurs on every website you visit — comments, posts, titles, chats — in **Thai and English**. It never sends what you read anywhere: there is no server, no account, no analytics.

Works on **Chrome, Edge, Brave, Opera** and **Firefox** (one Manifest V3 codebase).

> 🇹🇭 ภาษาไทยอยู่ด้านล่าง — [ไปที่ภาษาไทย](#ภาษาไทย)

---

## Features

- **Thai that actually works.** Thai has no spaces between words, so Safeguard uses the browser's built-in Thai word segmenter. "สัส" is hidden, "สัสดี" is not; "หี" is hidden, "หีบ" is not; "เชี่ย" is hidden, "เชี่ยวชาญ" is not.
- **Few false positives in English.** Whole-word matching plus an allow list: "class", "assessment", "Scunthorpe", "Matsushita", "cocktail" and "niggardly" stay untouched. Identity words (nationalities, religions, "gay", "black") are never treated as profanity.
- **Hard to dodge.** Catches leetspeak (`sh1t`, `$hit`, `a55hole`), stretched words (`fuuuuck`, `เหี้ยยยย`), accents and full-width letters.
- **Three ways to hide:** Mask (`****`), Blur, or Remove.
- **Strict mode** for mild words (damn, crap, กู, มึง).
- **Your own words:** add words to hide, words to never hide, and sites to pause. Settings sync across your devices.
- **Safe on modern sites:** never touches what you're typing (inputs, editors), works inside iframes and Shadow DOM, doesn't break React/Vue pages, and restores the original text when you turn it off.
- **Fast:** 20,000 comments filtered in under half a second; typical page updates take about a millisecond.

## Install (development)

1. Clone this repo.
2. **Chrome / Edge / Brave:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, choose the `extension/` folder.
3. **Firefox (140+):** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, choose `extension/manifest.json`.

## Development

Requires Node.js 20+. No dependencies to install.

```bash
npm test              # matcher unit tests (Thai + English, false positives, performance)
npm run test:e2e      # loads the real extension in Chromium + Firefox and checks a test page
npm run test:e2e:real # + public websites; reports hidden words with context to review false positives
npm run package       # builds dist/safeguard-<version>.zip for the stores
node tests/harness/serve.mjs   # http://localhost:8765/tests/harness/content.html
```

The e2e tests use throwaway browser profiles and need Playwright's Chromium
(`npx playwright install chromium`, or set `CHROMIUM_PATH`) and Firefox 138+
(or set `FIREFOX_PATH`). Branded Google Chrome can't be used: it ignores
`--load-extension` since version 137. Screenshots land in `dist/e2e/`.

The harness runs the **real** content script, popup and options page in a normal browser tab with a fake `chrome.*` API (`tests/harness/chrome-shim.js`), so you can debug without reloading the extension.

### Project layout

```
extension/
  manifest.json          MV3, works in Chromium and Firefox
  background.js          install defaults + toolbar badge count
  content/matcher.js     pure text matching (no DOM), unit-tested in Node
  content/content.js     walks the page, hides words, watches for changes
  content/content.css    blur style (CSS Custom Highlight API)
  wordlists/en.js        English words
  wordlists/th.js        Thai words
  shared/                settings, i18n helper, design tokens
  popup/  options/       UI
  _locales/en, th        UI translations
tests/                   unit tests + browser harness
scripts/package.mjs      store zip builder
```

### Adding or fixing words

Edit `extension/wordlists/en.js` or `th.js`. Patterns:

| Pattern  | Matches                         | Example                               |
|----------|---------------------------------|---------------------------------------|
| `word`   | whole word only                 | `ass` hides "ass", not "class"        |
| `*word*` | anywhere inside a word          | `*fuck*` hides "motherfucker"         |
| `word*`  | words starting with it          | `slut*` hides "slutty"                |
| `*word`  | words ending with it            |                                       |

Every list has `strong` (always hidden), `mild` (Strict mode only) and `allow` (never hidden). For Thai, use `*word*` only when the word never appears inside a normal word. Then add a test in `tests/matcher.test.js` for both "should hide" and "should not hide".

## Privacy

Safeguard collects nothing. All filtering happens inside your browser; the extension makes no network requests at all. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE). Free for everyone, forever.

---

## ภาษาไทย

**Safeguard คือส่วนขยายกรองคำหยาบ ภาษาไทยและอังกฤษ ฟรี โอเพนซอร์ส และทำงานในเครื่องคุณ 100%**

- **รองรับภาษาไทยจริง** ใช้ตัวตัดคำภาษาไทยที่มีในเบราว์เซอร์ จึงซ่อน "สัส" แต่ไม่ซ่อน "สัสดี", ซ่อน "หี" แต่ไม่ซ่อน "หีบ", ซ่อน "เชี่ย" แต่ไม่ซ่อน "เชี่ยวชาญ"
- **จับคำเลี่ยงได้** เช่น `sh1t`, `fuuuck`, `เหี้ยยยย`, `เหี้ยๆ`
- **3 วิธีซ่อน:** แทนด้วย `***`, เบลอ, หรือลบออก
- **โหมดเข้มงวด** ซ่อนคำระดับเบาด้วย เช่น กู มึง
- **เพิ่มคำเอง / ยกเว้นคำ / หยุดกรองบางเว็บ** ได้ในหน้าตั้งค่า
- **ไม่ยุ่งกับช่องที่คุณกำลังพิมพ์** และคืนข้อความเดิมทันทีเมื่อปิด
- **ไม่เก็บข้อมูลใดๆ** ไม่มีเซิร์ฟเวอร์ ไม่มีบัญชี ไม่มี analytics

### ติดตั้งแบบนักพัฒนา

- **Chrome / Edge:** เปิด `chrome://extensions` → เปิด Developer mode → Load unpacked → เลือกโฟลเดอร์ `extension/`
- **Firefox:** เปิด `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → เลือก `extension/manifest.json`

### แจ้งคำที่ซ่อนผิด หรือคำที่ยังไม่ถูกซ่อน

เปิด issue ที่ GitHub หรือแก้ไฟล์ `extension/wordlists/th.js` แล้วส่ง Pull Request พร้อมเทสต์ใน `tests/matcher.test.js`
