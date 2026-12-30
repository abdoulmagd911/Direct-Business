/**
 * Landing 94 — a corrected report's own words, without a browser: its version, what it corrects and why, and the plain
 * list of what changed, in English and in Arabic, in the CSV and the PowerPoint (V770 to V773). Every value is made up.
 * Sabotage: tests/sabotage/landing-94.mjs.
 */
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { changesOf, csvOf, outlineOf, type Speak } from '../../../src/modules/reports/export/outline';
import { deck } from '../../../src/modules/reports/export/pptx';
import type { Change, Report } from '../../../src/modules/reports/types';

const say = (locale: 'en' | 'ar') =>
  createTranslator({
    locale,
    messages: locale === 'ar' ? ar : en,
    namespace: 'pages.numberedReports' as never,
  }) as unknown as Speak;
const who = (id: string | null) => (id === 'p1' ? 'Test Person' : '—');
const plain = (s: string) => s.replace(/[\u2066\u2069]/g, '');
const at = (type: Change['type']) => ({ type, section: type, name_en: null, name_ar: null });
const kpi = {
  name_en: 'Made-up KPI',
  name_ar: 'مؤشر مختلق',
  source: null,
  measure: 'typed' as const,
  unit: 'percent' as const,
  percent: null,
};

const CHANGES: Change[] = [
  { ...at('results'), kind: 'figure', how: 'changed', item: { figure: 'revenue', at: 'now' }, before: 400, after: 450 },
  { ...at('results'), kind: 'figure', how: 'changed', item: { figure: 'units', at: 'before' }, before: 3, after: 2 },
  {
    ...at('kpi_pace'),
    kind: 'measure',
    how: 'changed',
    item: kpi,
    before: { target: 90, actual: null },
    after: { target: 90, actual: 85 },
  },
  {
    ...at('achievements'),
    kind: 'achievement',
    how: 'added',
    item: {},
    before: null,
    after: { en: 'Made-up late one', ar: 'إنجاز مختلق', on: '2026-11-20' },
  },
  {
    ...at('challenges'),
    kind: 'line',
    how: 'changed',
    item: { body: 'Made-up delay' },
    before: { person_id: 'p1', on: null, open: true },
    after: { person_id: 'p1', on: null, open: false },
  },
  {
    ...at('challenges'),
    kind: 'line',
    how: 'removed',
    item: { body: 'Made-up old one' },
    before: { person_id: null, on: null, open: true },
    after: null,
  },
  { ...at('notes'), kind: 'section', how: 'added', item: {}, before: null, after: true },
];

const report: Report = {
  id: 'r2',
  version: 3,
  status: 'issued',
  from: '2026-11-01',
  to: '2026-11-30',
  year: 2026,
  year_start: '2026-01-01',
  due_on: '2026-12-05',
  number: 'RPT-2026-002-V2',
  issued_on: '2026-12-04',
  issued_by: 'p1',
  person_id: 'p1',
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
  sections: [],
  edition: 2,
  reason: 'A made-up invoice\ncame late',
  corrects: { id: 'r1', number: 'RPT-2026-002', changes: CHANGES },
  replaced_by: null,
  correction: null,
  can_correct: false,
  since: null,
};

describe('the list of what changed (V773)', () => {
  it('says each thing in plain words, under its section, with the difference', () => {
    const said = changesOf(CHANGES, 1, 'en', say('en'), who);
    expect(said.map((g) => [g.title, ...g.lines.map(plain)])).toEqual([
      ['Results', 'Revenue (SAR): was 400, now 450 (+50)', 'Bookings · A year before: was 3, now 2 (-1)'],
      ['KPI pace', 'Made-up KPI · Actual: was —, now 85%'],
      ['Achievements', 'Added: Made-up late one · 20 Nov 2026'],
      ['Challenges', 'Made-up delay: was Test Person · Open, now Test Person · Solved', 'Taken out: Made-up old one'],
      ['Notes', 'Section added'],
    ]);
  });

  it('says it in Arabic, with Western digits', () => {
    const [results, , wins, lines] = changesOf(CHANGES, 1, 'ar', say('ar'), who);
    expect(plain(results!.lines[0]!)).toBe('الإيرادات (ريال): من 400 إلى 450 (+50)');
    expect(wins!.lines[0]).toContain('أُضيف: إنجاز مختلق');
    expect(lines!.lines[0]).toContain('محلول');
  });
});

describe('the files carry the version (V771)', () => {
  it('the CSV says the version, what it corrects, why, and what changed', () => {
    const csv = plain(csvOf(outlineOf(report, 'en', say('en'), who)));
    expect(csv).toContain('"Number","RPT-2026-002-V2"');
    expect(csv).toContain('"Version","2"');
    expect(csv).toContain('"Corrects","RPT-2026-002"');
    expect(csv).toContain('"Reason","A made-up invoice came late"');
    expect(csv).toContain('What changed from RPT-2026-002');
    expect(csv).toMatch(/Results · Revenue \(SAR\): was 400, now 450 \(\+50\)/);
  });

  it('the PowerPoint says it on its first slide and at the foot of the others', () => {
    const slides = deck(outlineOf(report, 'ar', say('ar'), who)).filter((f) => /slides\/slide\d+\.xml$/.test(f.name));
    expect(slides[0]!.text).toContain('النسخة: 2');
    expect(slides[0]!.text).toContain('تصحح: RPT-2026-002');
    expect(slides.length).toBeGreaterThan(1);
    for (const s of slides.slice(1)) expect(s.text).toContain('RPT-2026-002-V2 · ');
  });

  it('a replaced report says so, and a first version says it is the first', () => {
    const first: Report = { ...report, number: 'RPT-2026-002', edition: 1, reason: null, corrects: null };
    const gone = { id: 'r2', number: 'RPT-2026-002-V2', issued_on: '2026-12-04' };
    expect(csvOf(outlineOf(first, 'en', say('en'), who))).toContain('"Version","1"');
    expect(csvOf(outlineOf(first, 'en', say('en'), who))).not.toContain('Replaced by');
    expect(csvOf(outlineOf({ ...first, replaced_by: gone }, 'en', say('en'), who))).toContain(
      '"Replaced by","RPT-2026-002-V2"',
    );
  });

  it('tells a reader who may not open every section that the list may be shorter', () => {
    const closed = {
      id: 's',
      type: 'results',
      name_en: null,
      name_ar: null,
      page: 'finance',
      closed: true,
      data: null,
    };
    const shut = { ...report, sections: [closed] } as Report;
    expect(csvOf(outlineOf(shut, 'en', say('en'), who))).toContain('Some sections are not open to you');
    expect(csvOf(outlineOf(report, 'en', say('en'), who))).not.toContain('Some sections are not open to you');
  });

  it('the pipeline says which day it is from, and only on a correction (V777)', () => {
    const board = { board: 'b', name_en: 'Made-up board', name_ar: 'لوحة مختلقة', stages: [] };
    const pipeline = (data: object) =>
      ({
        ...report,
        sections: [{ id: 's', type: 'pipeline', name_en: null, name_ar: null, page: 'pipeline', closed: false, data }],
      }) as unknown as Report;
    const kept = pipeline({ boards: [board], as_of: '2026-12-03' });
    expect(csvOf(outlineOf(kept, 'en', say('en'), who))).toContain('Made-up board · As it stood on 3 Dec 2026');
    expect(csvOf(outlineOf(kept, 'ar', say('ar'), who))).toContain('لوحة مختلقة · كما كان في 3 ديسمبر 2026');
    expect(csvOf(outlineOf(pipeline({ boards: [board] }), 'en', say('en'), who))).not.toContain('As it stood');
  });
});
