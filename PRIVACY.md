# Privacy Policy — Safeguard

_Last updated: 28 November 2026_

**Short version: Safeguard does not collect, store, send, or sell any of your data.**

## What Safeguard does

Safeguard reads the text of the web pages you open so it can find and hide profanity. This happens **entirely inside your browser**, on your device. The extension contains no code that sends data over the network, has no server, and uses no analytics, tracking, or advertising.

## Data stored

Your settings (on/off, hiding style, strict mode, languages, your custom words, words you never want hidden, and paused websites) are saved with the browser's `storage.sync` API. If you have browser sync turned on, your browser vendor (e.g. Google, Microsoft, Mozilla) syncs these settings between your own devices under their privacy policy. Safeguard's developers never receive them.

A temporary count of hidden words per tab (shown on the toolbar badge) is kept in `storage.session` and is deleted when the tab or browser closes.

## Permissions

| Permission | Why |
|---|---|
| Access to all websites (content script) | To read page text and hide profanity on any site you visit. |
| `storage` | To save your settings. |
| `activeTab` | So the popup can show which site you're on, to pause filtering for that site. |

## Changes

If this policy ever changes, the new version will be published in this file in the project's public repository, with a new date above.

## Contact

Questions: open an issue at https://github.com/france8520/Safeguard-v.4/issues

---

## นโยบายความเป็นส่วนตัว (ภาษาไทย)

**Safeguard ไม่เก็บ ไม่ส่ง และไม่ขายข้อมูลใดๆ ของคุณ**

ส่วนขยายอ่านข้อความบนหน้าเว็บเพื่อซ่อนคำหยาบ โดยทำงานในเบราว์เซอร์บนเครื่องของคุณทั้งหมด ไม่มีเซิร์ฟเวอร์ ไม่มีการส่งข้อมูลผ่านเครือข่าย และไม่มีการติดตามผู้ใช้ การตั้งค่าถูกเก็บด้วย `storage.sync` ของเบราว์เซอร์ (ซิงก์ระหว่างอุปกรณ์ของคุณเองหากเปิดใช้การซิงก์) ผู้พัฒนาไม่ได้รับข้อมูลเหล่านี้
