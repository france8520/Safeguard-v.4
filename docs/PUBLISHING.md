# Publishing checklist

One zip (`npm run package` → `dist/safeguard-<version>.zip`) works for all three stores.

| Store | Cost | Review time (typical) | Link |
|---|---|---|---|
| Chrome Web Store | US$5 one-time developer fee | 1–3 days, longer for first submission | https://chrome.google.com/webstore/devconsole |
| Microsoft Edge Add-ons | Free | up to ~7 days | https://partner.microsoft.com/dashboard/microsoftedge |
| Firefox Add-ons (AMO) | Free | hours to days | https://addons.mozilla.org/developers/ |

## Before the first upload

- [ ] Test by hand in Chrome and Firefox (load unpacked) on: YouTube comments, Facebook, X, Reddit, Pantip, a Thai news site, Gmail (compose box must stay untouched).
- [ ] Try all three modes, Strict mode, pausing a site, adding a custom word.
- [ ] `npm test` passes.
- [ ] Bump `version` in `extension/manifest.json` (and `package.json`) for every upload.
- [ ] Make the GitHub repo public (the privacy policy and "Report a word" links point to it).

## Store listing copy

**Name:** Safeguard – Profanity Filter (Thai & English)

**Short description (EN):** Hides profanity on every website, in Thai and English. Free, open source, and runs 100% on your device.

**Short description (TH):** ซ่อนคำหยาบบนทุกเว็บไซต์ ทั้งภาษาไทยและอังกฤษ ฟรี โอเพนซอร์ส และทำงานในเครื่องคุณ 100%

**Category:** Productivity (Chrome) / Privacy & Security or Social & Communication (Firefox)

**Long description:** reuse the Features list from README.md (both languages).

## Chrome Web Store "Privacy practices" tab

- **Single purpose:** "Hide profanity in the text of web pages the user visits."
- **Host permission justification (content script on all URLs):** "Profanity can appear on any website, so the content script must run on every page to find and hide it. Page text is processed locally and never transmitted."
- **storage:** "Save the user's settings (mode, custom words, paused sites)."
- **activeTab:** "Show the current site in the popup so the user can pause filtering there."
- **Remote code:** No.
- **Data usage:** check *nothing* — the extension collects no user data. Certify the three disclosures.
- **Privacy policy URL:** `https://github.com/france8520/Safeguard-v.4/blob/main/PRIVACY.md`

## Firefox (AMO)

- The manifest already declares `data_collection_permissions: { required: ["none"] }` and a fixed add-on ID. Don't change the ID after the first upload.
- AMO asks for source code only if code is minified/bundled. It isn't, so upload the zip as-is.

## Assets to prepare

- Screenshots: 1280×800 (Chrome/Edge), at least one in Thai and one in English. Use `tests/harness/content.html` with blur mode for a clear before/after.
- Small promo tile: 440×280 (Chrome).
- Icon: 128×128 (already in `extension/icons/icon128.png`).
