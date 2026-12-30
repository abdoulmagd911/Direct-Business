/**
 * Landing 85 — a report's cost and profit that may still change say so in its files as they do on its page (V362), and a
 * person's open work counts every kind the database holds them to (V363). Every value is made up.
 * Sabotage: tests/sabotage/landing-85.mjs.
 */
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { openWorkCount } from '../../../src/modules/org/open-work';
import { csvOf, outlineOf, type Speak } from '../../../src/modules/reports/export/outline';
import { deck } from '../../../src/modules/reports/export/pptx';
import type { Report, Section } from '../../../src/modules/reports/types';

const say = (locale: 'en' | 'ar') =>
  createTranslator({
    locale,
    messages: locale === 'ar' ? ar : en,
    namespace: 'pages.numberedReports' as never,
  }) as unknown as Speak;
const who = () => 'Test Person';

const money = {
  from: '2026-11-01',
  to: '2026-11-30',
  units: 2,
  revenue: 400,
  cost: 300,
  profit: 100,
  provisional: { units: 1 },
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
  number: 'RPT-2026-015',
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
  sections: [],
};
const known = { ...money, provisional: { units: 0 } };
const section = (type: 'results' | 'finance_summary', data: unknown) =>
  ({ id: 'a', type, name_en: null, name_ar: null, page: 'finance', closed: false, data }) as unknown as Section;
const out = (s: Section, locale: 'en' | 'ar' = 'en') =>
  outlineOf({ ...report, sections: [s] }, locale, say(locale), who);
const slides = (s: Section, locale: 'en' | 'ar' = 'en') =>
  deck(out(s, locale))
    .map((f) => f.text)
    .join('');

describe('a figure that may still change says so in the file (V362)', () => {
  it('the Results leave marked Provisional, in the CSV and on the slide', () => {
    const s = section('results', { now: money, before: known });
    expect(csvOf(out(s))).toContain('\r\n"Provisional"\r\n');
    expect(slides(s)).toContain('Provisional');
    expect(csvOf(out(s, 'ar'))).toContain('"مبدئي"');
    expect(slides(s, 'ar')).toContain('مبدئي');
  });

  it('the Finance summary leaves marked Provisional too', () => {
    const s = section('finance_summary', { ...money, months: [{ ...money, month_on: '2026-11-01' }] });
    expect(csvOf(out(s))).toContain('\r\n"Provisional"\r\n');
    expect(slides(s)).toContain('Provisional');
  });

  it('a report whose costs are all known carries no mark, whatever the year before says', () => {
    const s = section('results', { now: known, before: money });
    expect(csvOf(out(s))).not.toContain('Provisional');
    expect(slides(s)).not.toContain('Provisional');
    expect(csvOf(out(section('finance_summary', { ...known, months: [] })))).not.toContain('Provisional');
  });
});

describe('open work (V463, V363, V366)', () => {
  const none = { tasks: 0, projects: 0, action_items: 0, sides: 0, templates: 0, heads: [] };
  it('counts recurring templates, Pipeline cards and draft reports with the rest', () => {
    expect(
      openWorkCount({ ...none, tasks: 1, projects: 1, action_items: 1, sides: 1, templates: 2, cards: 3, reports: 4 }),
    ).toBe(13);
    expect(openWorkCount({ ...none, templates: 2 })).toBe(2);
    expect(openWorkCount({ ...none, kpis: 3 }), 'the KPIs they are Responsible for').toBe(3);
    expect(openWorkCount(null)).toBe(0);
  });
});
