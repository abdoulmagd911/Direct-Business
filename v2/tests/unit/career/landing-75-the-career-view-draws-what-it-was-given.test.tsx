/**
 * Landing 75 (V673) — the Career view on the screen (boards 25 and 26). It draws the blocks it was given, in order and by
 * their names in the page's language; a cycle with a result shows it with its grade, one without says so and names its
 * step; the company KPIs open on the newest cycle and a figure not entered reads "—"; a strength says its figure in
 * words that fit how it is scored, with its achievement beside it only where there is one. It names who may read it, and
 * offers other people only to a person who may open them. What a person may read is the database's (CRV-01). Every name
 * and figure is made up.
 * Sabotage: tests/sabotage/landing-75.mjs.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { CareerCycle, CareerView as View, CompanyKpi, Strength } from '../../../src/modules/career/types';
import { inWords, parts } from '../finance/landing-32-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { CareerView } = await import('../../../src/modules/career/screens/CareerView');

const kpi = (over: Partial<CompanyKpi> = {}): CompanyKpi => ({
  id: 'c1',
  title_en: 'Made-up company figure',
  title_ar: 'رقم تجريبي',
  unit: 'SAR',
  scoring: 'ratio',
  rating_max: null,
  target: 6000,
  actual: 5400,
  pct: 90,
  ...over,
});
const strength = (over: Partial<Strength>): Strength => ({
  ...kpi({ unit: null }),
  direction: 'higher',
  achievement: null,
  ...over,
});
const cycle = (name: string, over: Partial<CareerCycle> = {}): CareerCycle => ({
  id: name,
  name,
  starts_on: `${name.slice(0, 4)}-04-01`,
  ends_on: '2027-03-31',
  step: 'locked',
  result: { pct: 82, grade: 'B', passed: true },
  counted: 48,
  evidence_from: `${name.slice(0, 4)}-04-01`,
  company_kpis: [kpi()],
  ...over,
});
const person = { id: 'p1', full_name_en: 'Test Person', full_name_ar: 'شخص تجريبي', me: true };
const view = (over: Partial<View> = {}): View => ({
  person,
  people: [person],
  can_edit: false,
  blocks: [
    { type: 'cycles', title_en: 'Made-up cycles', title_ar: 'دورات تجريبية', rows: 5 },
    { type: 'company_kpis', title_en: 'Made-up company', title_ar: 'شركة تجريبية', rows: 5 },
    { type: 'strengths', title_en: 'Made-up strengths', title_ar: 'قوة تجريبية', rows: 5 },
  ],
  cycles_on_record: 2,
  cycles: [
    cycle('2026-27', {
      step: 'manager_review',
      result: null,
      company_kpis: [kpi({ id: 'new', actual: null, pct: null })],
    }),
    cycle('2025-26'),
  ],
  strengths: [
    strength({ id: 's1', title_en: 'Made-up wins', target: 10, actual: 9 }),
    strength({ id: 's2', title_en: 'Made-up complaints', target: 4, actual: 3, direction: 'lower' }),
    strength({
      id: 's3',
      title_en: 'Made-up manner',
      scoring: 'rating',
      rating_max: 5,
      target: null,
      actual: 4,
      achievement: { id: 'x1', number: 'ACH-0001', title: 'Made-up proof', happened_on: '2026-01-12' },
    }),
  ],
  strengths_cycle: '2025-26',
  ...over,
});
const draw = (v: View, locale: 'en' | 'ar' = 'en') => renderToStaticMarkup(inWords(<CareerView view={v} />, locale));
const texts = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`${attr}="[^"]*"[^>]*>([^<]*)<`, 'g'))].map((m) => m[1]);

describe('the Career view', () => {
  it('draws the blocks it was given, by their names in the page’s language', () => {
    const html = draw(view());
    expect([...html.matchAll(/data-career-block="(\w+)"/g)].map((m) => m[1])).toEqual([
      'cycles',
      'company_kpis',
      'strengths',
    ]);
    expect(html).toContain('Test Person');
    expect(html).toContain('2 cycles on record');
    const arabic = draw(view(), 'ar');
    expect(arabic).toContain('دورات تجريبية');
    expect(arabic).toContain('شخص تجريبي');
    expect(arabic).not.toContain('Made-up cycles');
    expect(draw(view({ blocks: [] }))).toContain(en.pages.career.nothingShown);
  });

  it('a cycle with a result shows it; one without says so and names its step, never a nought', () => {
    const [open, locked] = parts(draw(view()), 'data-career-cycle');
    expect(open).toContain(en.pages.career.noResult);
    expect(open).toContain(en.pages.appraisal.step.manager_review);
    expect(open).not.toContain('data-career-pct');
    // V891: where the cycle renamed its step, by that name
    const step_name = { title_en: 'Made-up talk', title_ar: 'حديث تجريبي' };
    const renamed = view({ cycles: [cycle('2026-27', { step: 'manager_review', result: null, step_name })] });
    expect(draw(renamed), 'the step by the name its cycle gave it').toContain('Made-up talk');
    expect(draw(renamed, 'ar')).toContain('حديث تجريبي');
    expect(locked).toContain('82%');
    expect(locked).toContain('href="/appraisal?cycle=2025-04-01&amp;person=p1"');
  });

  it('the company KPIs open on the newest cycle, and a figure not entered reads as a dash', () => {
    const html = draw(view());
    expect(html).toContain('data-career-kpi="new"');
    expect(html).not.toContain('data-career-kpi="c1"');
    expect(texts(html, 'data-career-target')).toEqual(['6,000 SAR']);
    expect(texts(html, 'data-career-actual')).toEqual(['—']);
  });

  it('a strength says its figure in words that fit how it is scored', () => {
    const html = draw(view());
    expect(html).toContain('9 of 10 in 2025-26');
    expect(html).toContain('3 against a target of 4 in 2025-26');
    expect(html).toContain('Rated 4 of 5 by the manager in 2025-26');
  });

  it('puts an achievement beside a strength only where there is one', () => {
    const [first, , third] = parts(draw(view()), 'data-career-strength');
    expect(first).not.toContain('data-career-proof');
    expect(third).toContain('href="/kpis/achievements/x1"');
    expect(third).toContain('Made-up proof');
  });

  it('says why there is no strength: none reached the score, or no result yet', () => {
    expect(draw(view({ strengths: [] }))).toContain(en.pages.career.noStrengths);
    expect(draw(view({ strengths: null, strengths_cycle: null }))).toContain(en.pages.career.noStrengthsYet);
  });

  it('names who may read it, and offers other people only where there are some', () => {
    const mine = draw(view());
    expect(mine).toContain(en.pages.career.readersMe);
    expect(mine).not.toContain('data-career-people');
    expect(mine).not.toContain('data-career-edit');
    const other = { ...person, id: 'p2', me: false };
    const theirs = draw(view({ person: other, people: [person, other], can_edit: true }));
    expect(theirs).toContain(en.pages.career.readersOther);
    expect(theirs).toContain('data-career-people');
    expect(theirs).toContain('href="/settings/performance#setting-career.view"');
  });
});
