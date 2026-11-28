/* Fills [data-i18n], [data-i18n-placeholder], [data-i18n-title] from _locales. */
(function (root) {
  'use strict';
  const ext = root.browser || root.chrome;

  function t(key, subs) {
    return ext.i18n.getMessage(key, subs) || key;
  }

  function localize(scope) {
    const doc = scope || document;
    doc.documentElement && (doc.documentElement.lang = ext.i18n.getUILanguage());
    for (const el of doc.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of doc.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
    for (const el of doc.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of doc.querySelectorAll('[data-i18n-aria-label]')) el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  }

  root.SafeguardI18n = { t, localize };
})(globalThis);
