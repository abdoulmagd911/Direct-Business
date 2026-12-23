/**
 * Landing 93 (V750, V751, V753): the HR file's first column is the HR number; an item tied to an achievement category
 * says so in the set-up and shows its count on the appraisal, without a score, and the tie is sent when
 * it is changed. What a cycle with a locked appraisal offers is in the browser test. Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-93.mjs.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { MeProvider } from '@/core/auth/me-context';
import type { Me } from '@/core/auth/me';
import { hrCsv, type Appraisal, type Column, type HrRow } from '@/modules/appraisal/scoring';
import { formOf, nodeValues, setupOf, type Setup, type SetupNode } from '@/modules/appraisal/setup';
import { AppraisalRecord } from '@/modules/appraisal/screens/AppraisalRecord';
import { AppraisalSetup } from '@/modules/appraisal/screens/AppraisalSetup';
import { matchesPerson } from '@/modules/org/people-search';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => '/appraisal',
  useSearchParams: () => new URLSearchParams(),
}));

const node = (over: Partial<SetupNode>): SetupNode => ({
  id: 'a',
  parent_id: 's',
  kind: 'item',
  code: 'A',
  title_en: 'Made-up A',
  title_ar: 'مختلق أ',
  definition: null,
  unit: null,
  weight: 100,
  target: 10,
  cap_pct: 120,
  source: 'manual',
  scoring: 'ratio',
  points_table: null,
  rating_max: null,
  direction: 'higher',
  sort: 10,
  hidden: false,
  ...over,
});
const NODES = [
  node({ id: 's', parent_id: null, kind: 'section', code: 'S' }),
  node({ category: 'MADE_UP' }),
  node({ id: 'c', code: 'C', source: 'corporate' }),
];
const setup = (): Setup => ({
  starting: { pass_mark: 70, item_cap_pct: 120, section_weights: [], grade_bands_start: [], can_edit: true },
  bands_saved: true,
  bands: [],
  points_tables: [],
  categories: [{ code: 'MADE_UP', name_en: 'Made-up wins', name_ar: 'إنجازات مختلقة' }],
  templates: [{ id: 't', name: 'Made-up template', notes: null, cycles: 1, nodes: NODES }],
  cycles: [
    {
      id: 'c1',
      name: 'Made-up 2026-27',
      starts_on: '2026-04-01',
      ends_on: '2027-03-31',
      status: 'open',
      pass_mark: 70,
      template_id: 't',
      template_name: 'Made-up template',
      appraisals: 1,
      locked: 0,
      nodes: NODES,
    },
  ],
  next_cycle: null,
});
const words = (locale: 'en' | 'ar', child: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      <MeProvider me={{ levels: { appraisal: 'full' } } as unknown as Me}>{child}</MeProvider>
    </NextIntlClientProvider>,
  );
const drawn = (locale: 'en' | 'ar', part: 'cycles' | 'templates') =>
  words(locale, <AppraisalSetup setup={setup()} part={part} today="2026-12-22" />);

const appraisal = (count: number): Appraisal => {
  const base = { title_en: 'Made-up', title_ar: 'مختلق', weight: 100, actual: null, target: null, pct: null };
  const column: Column = {
    nodes: [
      { ...base, id: 's', parent_id: null, kind: 'section', code: 'S' },
      { ...base, id: 'a', parent_id: 's', kind: 'item', code: 'A' },
    ],
    final_pct: null,
    grade: null,
    missing: 1,
  };
  return {
    id: '00000000-0000-4000-8000-000000000001',
    cycle_id: 'c1',
    person_id: 'p1',
    evaluator_id: 'e1',
    step: 'manager_review',
    reader: 'evaluator',
    mine: false,
    version: 3,
    cycle: { name: 'Made-up 2026-27', starts_on: '2026-04-01', ends_on: '2027-03-31', pass_mark: 70 },
    person: { full_name_en: 'Test Person', full_name_ar: 'شخص', job_title_en: null, job_title_ar: null },
    evaluator: { full_name_en: 'Test Boss', full_name_ar: 'مدير' },
    self: column,
    manager: column,
    comments: {},
    meta: {
      a: {
        scoring: 'ratio',
        unit: null,
        definition: null,
        source: 'manual',
        direction: 'higher',
        rating_max: null,
        cap_pct: 120,
      },
    },
    evidence: { a: { code: 'MADE_UP', name_en: 'Made-up wins', name_ar: 'إنجازات مختلقة', count } },
    bands: [],
    can: {},
  } as unknown as Appraisal;
};

describe('an item tied to an achievement category (V751)', () => {
  it('names the category on the item in the set-up, in the language read', () => {
    expect(drawn('en', 'templates')).toMatch(/data-setup-category="MADE_UP"[^]*?Made-up wins/);
    expect(drawn('ar', 'templates')).toMatch(/data-setup-category="MADE_UP"[^]*?إنجازات مختلقة/);
    expect(drawn('en', 'templates').match(/data-setup-category=/g), 'only the item that is tied').toHaveLength(1);
  });

  it('sends the tie, and its removal, for a new item and for one a cycle already uses', () => {
    const f = formOf(node({ category: 'MADE_UP' }), 'item', 'S', 120);
    expect(nodeValues(f, false).category).toBe('MADE_UP');
    expect(nodeValues(f, false, true).category).toBe('MADE_UP');
    expect(nodeValues({ ...f, category: '' }, false, true).category).toBe('');
    expect(nodeValues({ ...f, kind: 'section' }, false)).not.toHaveProperty('category');
  });

  it('shows on the appraisal how many count, with the way to them only when there are some', () => {
    const three = words('en', <AppraisalRecord a={appraisal(3)} />);
    expect(three).toContain('3 counted');
    expect(three).toContain('href="/appraisal?person=p1&amp;cycle=2026-04-01#category-MADE_UP"');
    const none = words('ar', <AppraisalRecord a={appraisal(0)} />);
    expect(none).toContain('لا شيء محتسب');
    expect(none).not.toContain('#category-MADE_UP');
  });

  it('reads a set-up from before the list of categories as one with none', () => {
    expect(setupOf({ ...setup(), categories: undefined })?.categories).toEqual([]);
  });
});

describe('a points table a locked appraisal was scored by (V753)', () => {
  it('says so and offers no edit; another one is edited as before', () => {
    const table = {
      name_en: 'Made-up',
      name_ar: 'مختلق',
      full_marks: 10,
      bands: [{ from_pct: 0, points: 2 }],
      used: 1,
    };
    const s = {
      ...setup(),
      points_tables: [
        { ...table, id: 'p1', key: 'kept', locked: true },
        { ...table, id: 'p2', key: 'free', locked: false },
      ],
    };
    const html = words('en', <AppraisalSetup setup={s} part="points" today="2026-12-22" />);
    const [, kept, free] = html.split('data-setup-points="');
    expect(kept).toContain('data-setup-points-locked');
    expect(kept).not.toContain('data-setup-act="edit-points"');
    expect(free).not.toContain('data-setup-points-locked');
    expect(free).toContain('data-setup-act="edit-points"');
  });
});

describe('the HR number (V750)', () => {
  const row = (hr_number: string | null): HrRow => ({
    hr_number,
    name_en: 'Test Person',
    name_ar: null,
    cycle: 'Made-up',
    sections: [],
    final_pct: 80,
    grade: 'Made-up Good',
    locked_at: null,
    evidence: '',
  });
  it('is the first column of the HR file, kept as it is written, and empty where there is none', () => {
    const lines = hrCsv([row('0042'), row(null)], {
      number: 'HR number',
      name: 'Name',
      nameAr: 'Name (Arabic)',
      cycle: 'Cycle',
      final: 'Final %',
      grade: 'Grade',
      locked: 'Locked on',
      evidence: 'Evidence',
    }).split('\r\n');
    expect(lines[0]).toMatch(/^HR number,Name,/);
    expect(lines[1]).toMatch(/^0042,Test Person,/);
    expect(lines[2]).toMatch(/^,Test Person,/);
  });

  it('finds a person in Settings, People', () => {
    const person = { full_name_en: 'Test Person', full_name_ar: 'شخص', hr_number: 'HR-0042' };
    expect(matchesPerson(person as never, 'hr-0042')).toBe(true);
    expect(matchesPerson(person as never, 'hr-0043')).toBe(false);
  });
});
