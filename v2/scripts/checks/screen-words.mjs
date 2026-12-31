// @ts-check
// On screen the owner's words are Partner (never Company — V52) and Revenue · Cost · Profit (never Margin — V73).
// Checked in the wording catalogs and in JSX text; code may still say `companies.identify` or `margin` (a column, a
// type). Since 24 Dec the person who holds a record is Responsible / المسؤول, never its Owner / المالك, and an
// organisation is a Partner, never a client (V576). "Client ID" and "client number" stay: they are Direct Payments' own
// names for its number. The names the app never says at all (V59) are forbidden-words.mjs.
import { defineCheck, lineOf, literals, parseSource, select } from './lib.mjs';

const CHECK = 'screen-words';
const SCREEN_WORDS = /\bcompan(?:y|ies)\b|\bmargins?\b/gi;
/** V576. In a catalog only the wording is read, never the keys (`owner_id` and `clients` are names in the code). */
const HOLDER_WORDS = /\bowners?\b|\bclients?\b(?!\s+(?:IDs?|numbers?)\b)|مالك/gi;
/** A catalog line's wording, with what is not wording ({owner} is a value's name) blanked out. */
const wordingOf = (/** @type {string} */ line) =>
  line
    .replace(/^(\s*"(?:[^"\\]|\\.)*"\s*:)/, (key) => ' '.repeat(key.length))
    .replace(/\{\w+\}/g, (name) => ' '.repeat(name.length));
/**
 * V826 and V490: the Arabic words that were replaced, so one English word keeps one Arabic word. Read in ar.json only:
 * a file's column heading may still say any of them and is still understood.
 */
const RETIRED_ARABIC =
  /مساحة (?:ال)?عمل|دفتر الحسابات|مناقص|مستهدف|المرشح|التصفيات|مراقبة|هادئ|مهددة|مواظبة|الأدلة|رسوب|مورّد|معرّف العميل|أحد المسؤولين|المشرف|اً|(?<!الربح )الفعلي|نجاح أو|قائمة التحقق|لوحة فرص/g;
/** The one owner on screen: the person whose workspace this is, who alone may sign in as a test user (V656). */
const WORKSPACE_OWNER = /workspace owner's account|حساب مالك منصّة العمل/g;

/**
 * Labels let through by the owner's own exact words. Landing 34 (the 19 Nov test round, item 18) let Finance's
 * "Income by company" through; the test round of 2 Dec listed it as wrong and the owner's rule of 22 Dec is "Partner
 * for a company" with no exception (Landing 67), so the list is empty again: the word is refused everywhere.
 * @type {string[]}
 */
const OWNER_LABELS = [];
/** The text with the owner's labels blanked out, every other character where it was (so line numbers hold). */
const withoutOwnerLabels = (/** @type {string} */ text) =>
  OWNER_LABELS.reduce((out, label) => out.split(label).join(' '.repeat(label.length)), text);

export default defineCheck({
  name: CHECK,
  rule: 'V52/V73/V576: on screen never "Company", "Margin", "Owner" or "client" — say Partner, Responsible, and Revenue · Cost · Profit',
  run(ctx) {
    /** @type {import('./lib.mjs').Finding[]} */
    const out = [];
    const say = (/** @type {string} */ found) => `"${found}" on screen — say Partner / Revenue · Cost · Profit`;
    const sayHolder = (/** @type {string} */ found) => `"${found}" on screen — say Responsible / Partner (V576)`;
    const sayArabic = (/** @type {string} */ found) => `"${found}" was replaced — see the table of V826`;
    for (const file of select(ctx, ['messages/*.json'])) {
      const text = file.endsWith('/en.json') ? withoutOwnerLabels(ctx.read(file)) : ctx.read(file);
      SCREEN_WORDS.lastIndex = 0;
      for (let m; (m = SCREEN_WORDS.exec(text));)
        out.push({ check: CHECK, file, line: lineOf(text, m.index), message: say(m[0]) });
      text.split('\n').forEach((line, i) => {
        const words = wordingOf(line).replace(WORKSPACE_OWNER, ' ');
        for (const m of words.matchAll(HOLDER_WORDS))
          out.push({ check: CHECK, file, line: i + 1, message: sayHolder(m[0]) });
        if (file.endsWith('/ar.json'))
          for (const m of words.matchAll(RETIRED_ARABIC))
            out.push({ check: CHECK, file, line: i + 1, message: sayArabic(m[0]) });
      });
    }
    for (const file of select(ctx, ['src/**/*.{ts,tsx,js,jsx}'])) {
      const sf = parseSource(file, ctx.read(file));
      for (const lit of literals(sf)) {
        if (lit.kind !== 'jsx') continue;
        SCREEN_WORDS.lastIndex = 0;
        for (let m; (m = SCREEN_WORDS.exec(lit.text));)
          out.push({ check: CHECK, file, line: lit.line, message: say(m[0]) });
        for (const m of lit.text.matchAll(HOLDER_WORDS))
          out.push({ check: CHECK, file, line: lit.line, message: sayHolder(m[0]) });
      }
    }
    return out;
  },
});
