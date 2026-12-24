/**
 * Landing 62 — the appraisal, first version (the owner's yes, 15 Dec 2026; V666, V625, V68, V96). The page shows a
 * person's own achievements of a cycle grouped by appraisal section (the personal sections first, the department's work
 * last), each marked "Not counted" when it has no date or no evidence, the totals above them, and the department's KPIs
 * of the cycle beside them with the person's counted share; the choice of person is offered only to someone who has
 * more than themselves to choose. The counting and who may see it are the database's (APR-01): the page draws what it
 * was given. Every name and figure is made up.
 * Sabotage: tests/sabotage/landing-62.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { sectionsOf, type AppraisalAchievement, type AppraisalEvidence } from '../../../src/modules/appraisal/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { AppraisalEvidence: Screen } = await import('../../../src/modules/appraisal/screens/AppraisalEvidence');

const row = (n: number, over: Partial<AppraisalAchievement> = {}): AppraisalAchievement => ({
  id: `a${n}`,
  number: `ACH-2026-000${n}`,
  title: `Made-up achievement ${n}`,
  happened_on: `2026-05-0${n}`,
  day: `2026-05-0${n}`,
  category_id: 'c-problem',
  category_code: 'PROBLEM',
  category_en: 'Problem solving',
  category_ar: 'حل المشكلات',
  scope: 'department',
  section: null,
  deal_value: null,
  undated: false,
  no_evidence: false,
  counted: true,
  linkable: true,
  ...over,
});
const achievements = [
  row(1),
  row(2, { no_evidence: true, counted: false, linkable: false }),
  row(3, { happened_on: null, undated: true, counted: false }),
  row(4, {
    category_id: 'c-learn',
    category_code: 'LEARN',
    category_en: 'Training',
    category_ar: 'تدريب',
    scope: 'personal',
    section: 'SEC-LEARNING',
  }),
];
const answer = (over: Partial<AppraisalEvidence> = {}): AppraisalEvidence => ({
  person: {
    id: 'u1',
    full_name_en: 'Test Person One',
    full_name_ar: 'شخص تجريبي ١',
    job_title_en: null,
    job_title_ar: null,
    department_id: 'd1',
    me: true,
  },
  cycle: { start: '2026-04-01', end: '2027-03-31', label: '2026-27' },
  cycles: ['2026-04-01', '2025-04-01', '2024-04-01'],
  totals: { all: 4, counted: 2, undated: 1, no_evidence: 1, deal_value: 5000 },
  achievements,
  kpis: [
    {
      category_id: 'c-problem',
      code: 'PROBLEM',
      name_en: 'Problem solving',
      name_ar: 'حل المشكلات',
      year: 2026,
      target: 5,
      actual: 4,
      mine: 2,
    },
  ],
  people: [
    { id: 'u1', full_name_en: 'Test Person One', full_name_ar: 'شخص تجريبي ١', me: true },
    { id: 'u2', full_name_en: 'Test Person Two', full_name_ar: 'شخص تجريبي ٢', me: false },
  ],
  ...over,
});
const draw = (a: AppraisalEvidence, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? en : ar) as never} timeZone="Asia/Riyadh">
      <Screen answer={a} cycle="2026-04-01" person="" />
    </NextIntlClientProvider>,
  );

describe('The grouping', () => {
  it('puts the personal sections first and the department’s work last, each category once', () => {
    const s = sectionsOf(achievements);
    expect(s.map((x) => x.key)).toEqual(['SEC-LEARNING', 'department']);
    expect(s[1]!.categories).toHaveLength(1);
    expect(s[1]!.categories[0]!.rows).toHaveLength(3);
    expect(s[1]!.counted).toBe(1);
  });

  it('keeps a personal category that names no section with the department’s work', () => {
    const s = sectionsOf([row(1, { scope: 'personal', section: null })]);
    expect(s.map((x) => x.key)).toEqual(['department']);
  });
});

describe('The appraisal page', () => {
  it('names the person and the cycle, and shows the totals', () => {
    const html = draw(answer());
    expect(html).toContain('data-appraisal-cycle="2026-27"');
    expect(html).toContain('Test Person One');
    expect(html).toContain('data-appraisal-stat="counted"');
    expect(html).toContain('Counted: dated and with evidence.');
  });

  it('shows the personal section before the department’s work', () => {
    const html = draw(answer());
    expect(html.indexOf('Section SEC-LEARNING')).toBeGreaterThan(-1);
    expect(html.indexOf('Section SEC-LEARNING')).toBeLessThan(html.indexOf('Department work'));
  });

  it('marks what does not count, and why', () => {
    const html = draw(answer());
    expect(html).toContain('Not counted: no date');
    expect(html).toContain('Not counted: no evidence');
    expect(html).toContain('data-appraisal-row="a2" data-counted="false"');
    expect(html).toContain('data-appraisal-row="a1" data-counted="true"');
  });

  it('links an achievement only when the reader may open it', () => {
    const html = draw(answer());
    expect(html).toContain('href="/kpis/achievements/a1"');
    expect(html).not.toContain('href="/kpis/achievements/a2"');
  });

  it('puts the department’s KPI beside the evidence, with the person’s share', () => {
    const html = draw(answer());
    expect(html).toContain('data-appraisal-kpi="PROBLEM"');
    expect(html).toContain('Counted for this person');
  });

  it('says so when there is nothing in the cycle and no KPI in force', () => {
    const html = draw(
      answer({ achievements: [], kpis: [], totals: { all: 0, counted: 0, undated: 0, no_evidence: 0, deal_value: 0 } }),
    );
    expect(html).toContain('No achievements are dated in this cycle');
    expect(html).toContain('No department KPI is in force for this cycle');
  });

  it('offers the choice of person only to someone who has more than themselves to choose', () => {
    expect(draw(answer())).toContain('data-appraisal-people');
    expect(
      draw(answer({ people: [{ id: 'u1', full_name_en: 'Test Person One', full_name_ar: null, me: true }] })),
    ).not.toContain('data-appraisal-people');
  });

  it('offers the three cycles, labelled by their two years', () => {
    const html = draw(answer());
    expect(html).toContain('2026-27');
    expect(html).toContain('2025-26');
    expect(html).toContain('2024-25');
  });

  it('reads in Arabic', () => {
    const html = draw(answer(), 'ar');
    expect(html).toContain('الإنجازات في هذه الدورة');
    expect(html).toContain('عمل الإدارة');
    expect(html).toContain('غير محتسب: بلا تاريخ');
    expect(html).toContain('غير محتسب: بلا إثبات');
    expect(html).toContain('الدورة');
  });
});
