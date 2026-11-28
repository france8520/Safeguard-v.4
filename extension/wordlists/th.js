/*
 * Thai word list. Same pattern syntax as en.js.
 *
 * Thai has no spaces between words, so a plain entry like "หี" only matches
 * when it is a whole word according to the browser's Thai word segmenter
 * (Intl.Segmenter). That is what keeps "หีบ", "สัดส่วน", "สัสดี",
 * "เชี่ยวชาญ", "โหดเหี้ยม" and "แม่งาน" safe.
 *
 * Use *word* only for words that never appear inside a normal word. Those
 * also catch slang the segmenter doesn't know (e.g. "เงี่ยนว่ะ" is segmented
 * as "เงี่ย|นว่ะ", so "เงี่ยน" must be a *contains* entry).
 *
 * Words that are normal Thai on their own (หมา, ควาย, สัตว์, ตาย, มัน, ขี้,
 * เวร, สาด, กะหรี่ as in แกงกะหรี่) are only listed in insulting combinations.
 */
(function (root) {
  'use strict';
  const lists = (root.SafeguardWordlists = root.SafeguardWordlists || {});

  lists.th = {
    strong: [
      // never part of a normal word -> match anywhere
      '*ควย*', '*เย็ด*', '*เงี่ยน*', '*ระยำ*', '*ชิบหาย*', '*ฉิบหาย*', '*ชิปหาย*', '*แตด*',
      '*ส้นตีน*', '*กระหรี่*',
      // whole-word only (they appear inside normal words)
      'หี', 'เหี้ย', 'เหี่ย', 'เชี่ย', 'เชี้ย', 'สัส', 'สัด', 'แม่ง', 'แมร่ง', 'พ่อง',
      'ดอกทอง', 'อีดอก', 'กระดอ', 'หัวดอ', 'ร่าน', 'อีตัว',
      // insulting combinations of otherwise-normal words
      'ไอ้สัตว์', 'อีสัตว์', 'สัตว์นรก', 'ไอ้สาด', 'อีสาด', 'ลูกอีสาด',
      'อีกะหรี่', 'ลูกกะหรี่', 'ไอ้ควาย', 'อีควาย', 'ไอ้หมา', 'อีหมา', 'ชาติหมา',
      'ไอ้เวร', 'อีเวร', 'ตายห่า', 'ไอ้ห่า', 'อีห่า',
      'พ่อมึง', 'แม่มึง', 'พ่อมึงตาย', 'แม่มึงตาย',
    ],

    mild: [
      // rude pronouns / vulgar verbs that many people use casually
      'กู', 'มึง', '*มรึง*', 'เสือก', 'แดก', 'ตีน', 'ห่า', 'ตอแหล', 'จัญไร', 'อัปรีย์', 'ชาติชั่ว',
    ],

    allow: [
      // extra safety net for when the segmenter can't split the text
      'หีบ', 'สัดส่วน', 'สัสดี', 'เชี่ยว', 'เชี่ยวชาญ', 'เหี้ยม', 'โหดเหี้ยม', 'แม่งาน',
      'กระดอง', 'กูเกิล', 'กูเกิ้ล', 'กูรู', 'แดกดัน',
    ],
  };

  if (typeof module === 'object' && module.exports) module.exports = lists.th;
})(typeof globalThis !== 'undefined' ? globalThis : this);
