/**
 * Landing 79 — the numbered reports' own rules, without a browser: the periods of a kind in both years, the number as it
 * will be written, and what a report says once it leaves as a CSV or a PowerPoint. Every value is made up.
 * Sabotage: tests/sabotage/landing-79.mjs.
 */
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { csvOf, outlineOf, periodName, type Speak } from '../../../src/modules/reports/export/outline';
import { deck, pptx } from '../../../src/modules/reports/export/pptx';
import { crc32 } from '../../../src/modules/reports/export/zip';
import { numberIn } from '../../../src/modules/reports/screens/FiguresDialog';
import { change } from '../../../src/modules/reports/screens/Sheet';
import {
  listHref,
  nextPeriod,
  numberSample,
  periodsOf,
  placeOf,
  step,
  type Numbering,
  type Report,
} from '../../../src/modules/reports/types';

const say = (locale: 'en' | 'ar') =>
  createTranslator({
    locale,
    messages: locale === 'ar' ? ar : en,
    namespace: 'pages.numberedReports' as never,
  }) as unknown as Speak;
const quarterly = { months: 3, follows: 'department' } as const;
const appraisal = { months: 6, follows: 'appraisal' } as const;

describe('the periods of a kind (V715)', () => {
  it('a kind that follows the department year starts in January, one that follows the appraisal year in April', () => {
    expect(periodsOf(quarterly, 2026)).toEqual(['2026-01-01', '2026-04-01', '2026-07-01', '2026-10-01']);
    expect(periodsOf(appraisal, 2026)).toEqual(['2026-04-01', '2026-10-01']);
    expect(periodsOf({ months: 1, follows: 'appraisal' }, 2026).at(-1)).toBe('2027-03-01');
  });

  it('an appraisal year starts and ends where the database says it does (Landing 84)', () => {
    const starts = { 2026: '2026-04-01', 2027: '2027-07-01', 2028: '2028-01-01' };
    expect(periodsOf(appraisal, 2026, starts), 'it runs to the day the next one starts').toEqual([
      '2026-04-01',
      '2026-10-01',
      '2027-04-01',
    ]);
    expect(periodsOf(appraisal, 2027, starts)).toEqual(['2027-07-01']);
    expect(placeOf(appraisal, '2027-07-01', '2027-07-01')).toEqual({ year: '\u20662027-28\u2069', nth: 1 });
    expect(placeOf(appraisal, '2028-07-01', '2028-01-01')).toEqual({ year: '\u20662028\u2069', nth: 2 });
  });

  it('names a period by its place in its own year', () => {
    expect(placeOf(quarterly, '2026-07-01')).toEqual({ year: '2026', nth: 3 });
    expect(placeOf(appraisal, '2026-10-01')).toEqual({ year: '\u20662026-27\u2069', nth: 2 });
    expect(placeOf({ months: 3, follows: 'appraisal' }, '2027-01-01')).toEqual({ year: '\u20662026-27\u2069', nth: 4 });
    expect(periodName({ months: 1, follows: 'department' }, '2026-11-01', 'en', say('en'))).toBe('November 2026');
    expect(periodName(quarterly, '2026-07-01', 'en', say('en'))).toBe('Q3 2026');
    const yearly = { months: 12, follows: 'appraisal' } as const;
    const long = (locale: 'en' | 'ar', from: string) =>
      periodName(yearly, from, locale, say(locale), false, '2026-04-01').replace(/[\u2066\u2069]/g, '');
    expect(long('en', '2026-04-01')).toBe('2026-27');
    expect(long('en', '2027-04-01'), 'two yearly reports of one longer year are told apart').toBe('2026-27, part 2');
    expect(long('ar', '2027-04-01')).toBe('2026-27، الجزء 2');
  });

  it('offers the last period that is over, else the first one free', () => {
    const free = periodsOf(quarterly, 2026);
    expect(nextPeriod(free, 3, '2026-12-23')).toBe('2026-07-01');
    expect(nextPeriod(free, 3, '2027-01-01')).toBe('2026-10-01');
    expect(nextPeriod(periodsOf(quarterly, 2027), 3, '2026-12-23')).toBe('2027-01-01');
    expect(nextPeriod([], 3, '2026-12-23')).toBeUndefined();
    // the last part of a longer year is over with its year, not a whole period later (V596)
    expect(nextPeriod(['2026-04-01', '2027-04-01'], 12, '2027-07-01', '2027-07-01')).toBe('2027-04-01');
  });
});

describe('the number, the order and the address', () => {
  it('writes the number as it will be given (V716)', () => {
    const n: Numbering = {
      prefix: 'RPT',
      format: 'prefix_year_number',
      digits: 3,
      restarts: 'year',
      next: 15,
      used: 14,
      year: 2026,
      version: 1,
    };
    expect(numberSample(n)).toBe('RPT-2026-015');
    expect(numberSample({ ...n, format: 'year_number' })).toBe('2026-015');
    expect(numberSample({ ...n, format: 'prefix_number', digits: 4 })).toBe('RPT-0015');
  });

  it('moves a row one step and stops at both ends', () => {
    expect(step(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(step(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(step(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('keeps only what narrows the list in the address', () => {
    expect(listHref(2026, { kind: null, status: 'draft' })).toBe('/reports?year=2026&status=draft');
  });

  it('reads a typed figure, and refuses what is not one', () => {
    expect(numberIn('1,200.50')).toBe(1200.5);
    expect(numberIn('  ')).toBeNull();
    expect(numberIn('12x')).toBeUndefined();
    expect(numberIn('1.234')).toBeUndefined();
  });

  it('says the change on a year before, and nothing when that year had none', () => {
    expect(change(1136, 1000)).toBe('\u2066+13.6%\u2069');
    expect(change(900, 1000)).toBe('\u2066-10.0%\u2069');
    expect(change(5, 0)).toBeNull();
  });
});

const money = {
  from: '2026-11-01',
  to: '2026-11-30',
  units: 2,
  revenue: 400,
  cost: 300,
  profit: 100,
  provisional: { units: 0 },
};
const report: Report = {
  id: 'r',
  version: 1,
  status: 'issued',
  from: '2026-11-01',
  to: '2026-11-30',
  year: 2026,
  year_start: '2026-01-01',
  due_on: '2026-12-05',
  number: 'RPT-2026-014',
  issued_on: '2026-12-03',
  issued_by: 'p',
  person_id: 'p',
  kind: {
    id: 'k',
    name_en: 'Monthly',
    name_ar: 'شهري',
    months: 1,
    follows: 'department',
    due_day: 5,
    pdf: true,
    pptx: true,
    csv: true,
    english: true,
    arabic: true,
    shown: true,
    version: 1,
  },
  can_write: false,
  ended: true,
  next_number: null,
  edition: 1,
  reason: null,
  corrects: null,
  replaced_by: null,
  correction: null,
  can_correct: false,
  since: null,
  sections: [
    {
      id: 'a',
      type: 'results',
      name_en: null,
      name_ar: null,
      page: 'finance',
      closed: false,
      data: { now: money, before: { ...money, revenue: 200 } },
    },
    { id: 'b', type: 'kpi_pace', name_en: 'Made-up name', name_ar: null, page: 'kpis', closed: true, data: null },
    {
      id: 'c',
      type: 'next_targets',
      name_en: null,
      name_ar: null,
      page: null,
      closed: false,
      data: { lines: [{ id: 'l', body: '=1+1 & <b>', person_id: 'p', on: '2026-12-31', open: true }] },
    },
  ],
};
const who = (id: string | null) => (id ? 'Test Person' : '—');

describe('a report leaves (V715, V719)', () => {
  it('the CSV holds the same figures, a number as a number, and never a formula', () => {
    const csv = csvOf(outlineOf(report, 'en', say('en'), who));
    expect(csv.startsWith('\ufeff"Monthly report","November 2026"\r\n')).toBe(true);
    expect(csv).toContain('"Revenue (SAR)",400,200');
    expect(csv).toContain('"3","Next month"\r\n"\'=1+1 & <b> · Test Person · 31 Dec 2026"');
  });

  it('the achievements leave as the department’s, with their number (V734)', () => {
    const section = {
      ...report.sections[2]!,
      type: 'achievements',
      data: {
        total: 44,
        categories: [{ name_en: 'Made-up wins', name_ar: 'فوز تجريبي', count: 44 }],
        rows: [{ en: 'Made-up win', ar: null, number: 'ACH-1', on: '2026-11-03' }],
      },
    } as unknown as Report['sections'][number];
    expect(csvOf(outlineOf({ ...report, sections: [section] }, 'en', say('en'), who))).toContain(
      'Department 44 · Made-up wins 44',
    );
    expect(csvOf(outlineOf({ ...report, sections: [section] }, 'ar', say('ar'), who))).toContain('الإدارة');
  });

  it('a section closed to the reader leaves as closed, never with its figures', () => {
    const o = outlineOf(report, 'en', say('en'), who);
    expect(o.parts[1]).toEqual({ title: 'Made-up name', tables: [], lines: ['Not open to you'] });
  });

  it('the slides: a cover, then every section, each part of the file declared once', () => {
    const o = outlineOf(report, 'en', say('en'), who);
    const files = deck(o);
    const names = files.map((f) => f.name);
    expect(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(4);
    expect(new Set(names).size).toBe(names.length);
    const all = files.map((f) => f.text).join('');
    expect(all).toContain('=1+1 &amp; &lt;b&gt;');
    expect(all).not.toContain('<b>');
    expect(all).not.toContain('rtl="1"');
  });

  it('the Arabic slides run right to left and speak Arabic', () => {
    const all = deck(outlineOf(report, 'ar', say('ar'), who))
      .map((f) => f.text)
      .join('');
    expect(all).toContain('rtl="1"');
    expect(all).toContain('النتائج');
    expect(all).not.toContain('Results');
  });

  it('the file is a zip whose parts carry their own checksums', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const bytes = pptx(outlineOf(report, 'en', say('en'), who));
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 12, true)).toBe(deck(outlineOf(report, 'en', say('en'), who)).length);
  });
});
