import { riyadhDay } from '@/modules/tasks/rules';
import { readDay, type DateOrder } from '@/ui/grid/dates';
import type { Side } from '../types';
import { headingKey, type Target } from './columns';

// Landing 90 (V580): the rows of a file as api.partner_import_check and api.partner_import take them. A cell the app
// cannot use is left out and said in a note, never guessed at and never a reason to lose the row.

export type ClientKind = 'prepaid' | 'postpaid' | 'tender';
export type Choice = 'same' | 'separate' | 'skip';
export type LoadRow = {
  row: number;
  trade_name_en?: string;
  trade_name_ar?: string;
  official_name_en?: string;
  official_name_ar?: string;
  client_ids?: { value: string; kind?: ClientKind }[];
  vat?: string[];
  cr?: string[];
  website?: string;
  city?: string;
  country?: string;
  address?: string;
  notes?: string;
  client_since?: string;
  type?: string;
  owner_id?: string;
  contact?: { name_en?: string; name_ar?: string; job_title?: string; email?: string; phone?: string };
  choice?: Choice;
};

/** Why a cell was not used: `notes` in messages (partners.load.note.*). */
export type NoteCode =
  | 'rounded' // a long number the spreadsheet has rounded (3.1E+14)
  | 'no_number'
  | 'other_id' // an identity number that is no commercial registration
  | 'placeholder' // 3 then thirteen 1s then 3; 0000000000
  | 'bad_email'
  | 'bad_phone'
  | 'bad_date'
  | 'unknown_type'
  | 'unknown_owner'
  | 'unknown_kind'
  | 'only_first'
  | 'too_long';
export type Note = { target: Target; code: NoteCode; value: string };
export type Built = { rows: LoadRow[]; notes: Map<number, Note[]>; blank: number; totals: number };

export type Lookups = {
  type: (value: string) => string | undefined;
  owner: (value: string) => string | undefined;
};

const ARABIC = /\p{Script=Arabic}/u;
const LATIN = /[A-Za-z]/;

/** A cell's own words: no direction marks, no ="…" wrapper, one space, and nothing for the ways people write "none". */
export function clean(raw: string | undefined): string {
  let s = (raw ?? '')
    .normalize('NFC')
    .replace(/[\p{Cf}\p{Co}]/gu, '')
    .replace(/\p{Cc}+/gu, (c) => (c.includes('\n') ? '\n' : ' '))
    .trim();
  const wrapped = /^="?(.*?)"?$/s.exec(s);
  if (wrapped) s = wrapped[1]!.trim();
  s = s.replace(/^'(?=[\d+])/, '');
  s = s
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  if (
    /^(?:[-–—_.*?/\\]+|n\/?a|n\.a\.?|null|none|nil|undefined|nan|#n\/a|لا يوجد|لايوجد|غير متوفر|غير محدد|بدون)$/i.test(
      s,
    )
  )
    return '';
  return s;
}

const latinDigits = (s: string) =>
  s
    .replace(/[\u{0660}-\u{0669}]/gu, (d) => String(d.codePointAt(0)! - 0x660))
    .replace(/[\u{06F0}-\u{06F9}]/gu, (d) => String(d.codePointAt(0)! - 0x6f0));

/** The kind of client a payment word means; undefined when it says neither. */
export function kindOf(raw: string): ClientKind | undefined {
  const k = headingKey(raw);
  if (/(^| )(tender|tenders|منافسه|منافسات|مناقصه|مناقصات)( |$)/.test(k)) return 'tender';
  if (/post ?paid|(^| )(credit|deferred|اجل|الاجل|لاحق)( |$)/.test(k)) return 'postpaid';
  if (/pre ?paid|(^| )(prepayment|advance|wallet|مسبق|مقدم|محفظه)( |$)/.test(k)) return 'prepaid';
  return undefined;
}

type Say = (code: NoteCode, value: string) => void;

/** The numbers in a cell (it may hold several), each as it is written; one that cannot be trusted is said and left. */
function numbersIn(cell: string, say: Say): string[] {
  const out: string[] = [];
  for (const part of latinDigits(cell).split(/[,،;؛/|\n]+/)) {
    let v = part.trim();
    if (!v) continue;
    if (/^\d(?:\.\d+)?e\+?\d+$/i.test(v)) {
      say('rounded', v);
      continue;
    }
    v = v.replace(/^(\d+)\.0+$/, '$1');
    const digits = v.replace(/\D/g, '');
    if (!digits) {
      say('no_number', v);
      continue;
    }
    if (/^\d?(\d)\1{7,}\d?$/.test(digits) || /^0+$/.test(digits)) {
      say('placeholder', v);
      continue;
    }
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * Direct Payments writes several numbers into one cell, a line each with its label ("ID Type: VAT Number", "ID Number:
 * 310…", "VAT: 310…"). The labels say which is which: the VAT line is the VAT number, and the ID number is the CR only
 * when its type is one (a commercial registration, or the 700 number that replaced it). Null for any other cell.
 */
export function labelledNumbers(cell: string): { vat: string; cr: string; other: string } | null {
  const lines = new Map(
    cell.split('\n').map((l) => [headingKey(l.split(':')[0]!), l.slice(l.indexOf(':') + 1).trim()]),
  );
  const type = lines.get('id type');
  const id = lines.get('id number');
  if (type === undefined || id === undefined) return null;
  const kind = headingKey(type);
  const isCr = /(^| )(commercial|700|unified|cr)( |$)/.test(kind);
  const isVat = /(^| )(vat|tax)( |$)/.test(kind);
  return {
    vat: clean(lines.get('vat')) || (isVat ? clean(id) : ''),
    cr: isCr ? clean(id) : '',
    other: isCr || isVat ? '' : clean(id),
  };
}

/** One name cell as its English and Arabic parts: "Acme / أكمي" holds both, and either may stand in the other's column. */
export function namesIn(cell: string): { en?: string; ar?: string } {
  const one = cell.replace(/\n/g, ' ');
  if (!ARABIC.test(one)) return one ? { en: one } : {};
  if (!LATIN.test(one)) return { ar: one };
  const parts = cell
    .split(/\n|\s+[-–—|/]\s+|\s*[|/]\s*|\s*\((?=[^)]*\)\s*$)|\)\s*$/)
    .map((p) => p.trim())
    .filter(Boolean);
  const ar = parts.filter((p) => ARABIC.test(p) && !LATIN.test(p));
  const en = parts.filter((p) => !ARABIC.test(p));
  // only a clean cut is a cut: a name that mixes the two inside one part stays whole, in the script it opens with
  if (parts.length === 2 && ar.length === 1 && en.length === 1) return { en: en[0], ar: ar[0] };
  return ARABIC.test(one.replace(/^[^\p{L}]*/u, '')[0] ?? '') ? { ar: one } : { en: one };
}

/** The order a column writes its days in: told by any day past 12, else day first, as here. */
export function dateOrderOf(values: string[]): DateOrder {
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/.exec(latinDigits(clean(v)));
    if (m && +m[1]! > 12) return 'dmy';
    if (m && +m[2]! > 12) return 'mdy';
  }
  return 'dmy';
}

const TOTAL = new Set([
  'total',
  'totals',
  'grand total',
  'sub total',
  'subtotal',
  'المجموع',
  'الاجمالي',
  'اجمالي',
  'المجموع الكلي',
]);
const NAMES = ['trade_name_en', 'trade_name_ar', 'official_name_en', 'official_name_ar'] as const;

/**
 * `body` is the file from the row after its headings; `firstRow` is that row's own number in the file, so a note and
 * the preview name the row the person sees in Excel.
 */
export function buildRows(
  body: string[][],
  columns: (Target | null)[],
  side: Side,
  look: Lookups,
  firstRow: number,
): Built {
  const rows: LoadRow[] = [];
  const notes = new Map<number, Note[]>();
  let blank = 0;
  let totals = 0;
  const today = riyadhDay(new Date());
  const at = (t: Target) => columns.flatMap((c, i) => (c === t ? [i] : []));
  const sinceAt = at('client_since')[0];
  const order = sinceAt === undefined ? 'dmy' : dateOrderOf(body.map((r) => r[sinceAt] ?? ''));
  const where = new Map(columns.flatMap((c) => (c ? [[c, at(c)] as const] : [])));

  body.forEach((line, index) => {
    const row = firstRow + index;
    const all = (t: Target) => (where.get(t) ?? []).map((i) => clean(line[i])).filter(Boolean);
    const one = (t: Target) => all(t)[0] ?? '';
    const flat = (t: Target) => one(t).replace(/\n/g, ' ');
    if (![...where.keys()].some((t) => one(t))) {
      blank++;
      return;
    }
    const said: Note[] = [];
    const sayFor =
      (target: Target): Say =>
      (code, value) =>
        said.push({ target, code, value: value.length > 60 ? `${value.slice(0, 60)}…` : value });
    const out: LoadRow = { row };

    // a name goes by its script, not by its column: the English and Arabic columns of a real file are often swapped
    for (const [enCol, arCol] of [
      ['trade_name_en', 'trade_name_ar'],
      ['official_name_en', 'official_name_ar'],
    ] as const) {
      const a = namesIn(one(enCol));
      const b = namesIn(one(arCol));
      const en = a.en ?? b.en;
      const ar = b.ar ?? a.ar;
      if (en) out[enCol] = en;
      if (ar) out[arCol] = ar;
    }
    const first = line.map(clean).find(Boolean) ?? '';
    if (
      NAMES.some((n) => out[n] && TOTAL.has(headingKey(out[n]!))) ||
      (!NAMES.some((n) => out[n]) && TOTAL.has(headingKey(first)))
    ) {
      totals++;
      return;
    }

    if (side === 'client') {
      const words = one('client_kind');
      const kind = words ? kindOf(words) : undefined;
      if (words && !kind) sayFor('client_kind')('unknown_kind', words);
      const ids = all('client_id').flatMap((c) => numbersIn(c, sayFor('client_id')));
      if (ids.length) out.client_ids = [...new Set(ids)].map((value) => (kind ? { value, kind } : { value }));
      const day = one('client_since');
      if (day) {
        const read = readDay(day, order);
        // a Hijri year, or a day still to come, is not when they became a client
        if ('day' in read && read.day >= '1950' && read.day <= today) out.client_since = read.day;
        else sayFor('client_since')('bad_date', day);
      }
    }
    const cells = { vat: all('vat'), cr: [] as string[] };
    for (const c of all('cr')) {
      const l = labelledNumbers(c);
      cells.cr.push(l ? l.cr : c);
      if (l && !cells.vat.length && l.vat) cells.vat.push(l.vat);
      if (l?.other) sayFor('cr')('other_id', c.replace(/\n/g, ' · '));
    }
    for (const t of ['vat', 'cr'] as const) {
      const got = cells[t].flatMap((c) => numbersIn(c, sayFor(t)));
      if (got.length) out[t] = [...new Set(got)];
    }
    for (const [t, max] of [
      ['website', 300],
      ['city', 120],
      ['country', 120],
      ['address', 500],
    ] as const) {
      const v = flat(t);
      if (v.length > max) sayFor(t)('too_long', v);
      else if (v) out[t] = v;
    }
    const written = all('notes').join('\n');
    if (written.length > 4000) sayFor('notes')('too_long', written);
    else if (written) out.notes = written;

    const type = flat('type');
    if (type) {
      const key = look.type(type);
      if (key) out.type = key;
      else sayFor('type')('unknown_type', type);
    }
    const owner = flat('owner');
    if (owner) {
      const id = look.owner(owner);
      if (id) out.owner_id = id;
      else sayFor('owner')('unknown_owner', owner);
    }

    const contact: NonNullable<LoadRow['contact']> = {};
    const p = namesIn(one('contact_name_en'));
    const q = namesIn(one('contact_name_ar'));
    const personAr = q.ar ?? p.ar;
    const person = p.en ?? q.en ?? personAr;
    if (person) contact.name_en = person;
    if (personAr && personAr !== person) contact.name_ar = personAr;
    const mails = one('contact_email')
      .split(/[\s,;،؛/|<>]+/)
      .filter(Boolean);
    const good = mails.map((m) => m.replace(/^mailto:/i, '')).filter((m) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m));
    if (good[0]) contact.email = good[0];
    if (good.length > 1) sayFor('contact_email')('only_first', one('contact_email'));
    if (mails.length && !good.length) sayFor('contact_email')('bad_email', flat('contact_email'));
    const phones = latinDigits(one('contact_phone'))
      .split(/[,;،؛/|\n]+/)
      .map((v) => v.trim().replace(/^(\d+)\.0+$/, '$1'))
      .filter(Boolean);
    const real = phones.filter((v) => {
      const d = v.replace(/\D/g, '');
      return !/e\+?\d+$/i.test(v) && d.length >= 7 && d.length <= 20 && !/^(\d)\1+$/.test(d);
    });
    if (real[0]) contact.phone = real[0];
    if (real.length > 1) sayFor('contact_phone')('only_first', one('contact_phone').replace(/\n/g, ' '));
    if (phones.length && !real.length) sayFor('contact_phone')('bad_phone', flat('contact_phone'));
    const job = flat('contact_title');
    if (contact.name_en || contact.email || contact.phone) {
      if (job) contact.job_title = job;
      out.contact = contact;
    }

    rows.push(out);
    if (said.length) notes.set(row, said);
  });
  return { rows, notes, blank, totals };
}

/** A list's entry by either of its names or its key, whatever the capitals; undefined when two of them share the word. */
export function finder<T>(
  items: T[],
  wordsOf: (item: T) => (string | null | undefined)[],
  answer: (item: T) => string,
) {
  const by = new Map<string, string | null>();
  for (const item of items)
    for (const w of new Set(wordsOf(item).map((x) => headingKey(x ?? '')))) {
      if (!w) continue;
      const had = by.get(w);
      by.set(w, had === undefined || had === answer(item) ? answer(item) : null);
    }
  return (value: string) => {
    const k = headingKey(value);
    return by.get(k) ?? by.get(k.replace(/s$/, '')) ?? by.get(`${k}s`) ?? undefined;
  };
}
