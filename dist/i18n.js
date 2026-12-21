(function(root) {
'use strict';

const languages = {en: 'English', nb: 'Norsk (Bokmål)', sv: 'Svenska', da: 'Dansk',
  de: 'Deutsch', es: 'Español', uk: 'Українська', ar: 'العربية'};
const storageKey = 'blockquest:interface-language';
const translations = new Map((root.BQTranslations || '').trim().split('\n').filter(Boolean).map(line => {
  const [key, ...entries] = line.split('|');
  return [key, entries];
}));
const localeIndex = Object.keys(languages);
const argumentsByNode = new WeakMap();
const doc = root.document;
let language = 'en';
try {
  const stored = root.localStorage.getItem(storageKey);
  if (Object.hasOwn(languages, stored)) language = stored;
} catch {}

function t(key, args = {}) {
  const text = translations.get(key)?.[localeIndex.indexOf(language) - 1] || key;
  return text.replace(/\{(\w+)\}/g, (match, name) => {
    const value = args[name];
    return typeof value === 'function' ? value() : value ?? match;
  });
}
function apply(node) {
  const {i18n, i18nLabel, i18nPlaceholder} = node.dataset;
  const args = argumentsByNode.get(node);
  if (i18n !== undefined) {
    const value = t(i18n, args?.text);
    // Preserve the text node so live regions do not announce unchanged messages.
    if (node.textContent !== value) node.textContent = value;
  }
  if (i18nLabel) node.setAttribute('aria-label', t(i18nLabel, args?.label));
  if (i18nPlaceholder) node.setAttribute('placeholder', t(i18nPlaceholder));
}
const selector = '[data-i18n],[data-i18n-label],[data-i18n-placeholder]';
function translate(scope) {
  if (scope.matches?.(selector)) apply(scope);
  scope.querySelectorAll?.(selector).forEach(apply);
}
function set(node, key, args) {
  if (!node.dataset) { node.textContent = t(key, args); return node; }
  argumentsByNode.set(node, {...argumentsByNode.get(node), text: args});
  node.dataset.i18n = key;
  apply(node);
  return node;
}
function label(node, key, args) {
  if (!node.dataset) { node.setAttribute('aria-label', t(key, args)); return node; }
  argumentsByNode.set(node, {...argumentsByNode.get(node), label: args});
  node.dataset.i18nLabel = key;
  apply(node);
  return node;
}
function raw(node, text = '') {
  if (node.dataset) delete node.dataset.i18n;
  node.textContent = text;
}
function setLanguage(next) {
  if (!Object.hasOwn(languages, next)) return;
  language = next;
  doc.documentElement.lang = next;
  doc.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
  const picker = doc.getElementById('interfaceLanguage');
  if (picker) picker.value = next;
  translate(doc);
  try { root.localStorage.setItem(storageKey, next); } catch {}
}
root.BQI18n = {t, set, label, raw, translate, get language() { return language; }};
const picker = doc.getElementById('interfaceLanguage');
if (picker) picker.onchange = () => setLanguage(picker.value);
setLanguage(language);
new MutationObserver(records => {
  for (const {addedNodes} of records) {
    for (const node of addedNodes) if (node.nodeType === 1) translate(node);
  }
}).observe(doc.body, {subtree: true, childList: true});
})(globalThis);
