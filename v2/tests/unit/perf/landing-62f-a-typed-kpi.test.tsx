// @vitest-environment jsdom
// Landing 62f (V570 to V573): a KPI whose result is typed once a month — how its targets read, what the forms ask and
// send, and how its figure is written everywhere. Values are made up.
// Sabotage: tests/sabotage/landing-62f.mjs.
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  changeHow,
  COUNTED,
  formOf,
  formProblems,
  howWrite,
  measuredAs,
  sumsOf,
  writesOf,
  type PlanKpi,
} from '../../../src/modules/perf/kpis';
import { kpiFigure, kpiName, type PaceAnswer, type PaceRow } from '../../../src/modules/perf/pace';
import { emptyResult, reasonNeeded, resultProblems, resultValues } from '../../../src/modules/perf/result';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/reports/kpi-pace',
}));
const { KpiPace } = await import('../../../src/modules/perf/screens/KpiPace');

const kpi = (over: Partial<PlanKpi>): PlanKpi => ({
  ...COUNTED,
  source_fixed: null,
  category_id: 'c',
  code: 'SAT',
  name_en: 'Made-up satisfaction',
  name_ar: 'رضا تجريبي',
  parent_code: null,
  has_deal_value: false,
  active: true,
  hidden: false,
  responsible: null,
  months: [],
  ...over,
});
const months = (values: (number | null)[]) =>
  values.map((value, i) => ({ id: `m${i}`, month: i + 1, count: 0, value, version: 1 }));

describe('a typed KPI target', () => {
  it('reads a quarter as its months combine, and a target of 0 is a target', () => {
    const of = (combine: PlanKpi['combine'], v: (number | null)[]) =>
      sumsOf(kpi({ source: 'typed', combine, months: months(v) })).q1.value;
    expect(of('sum', [100, 200, 300])).toBe(600);
    expect(of('average', [90, 90, 90])).toBe(90);
    expect(of('latest', [80, 85, 90])).toBe(90);
    expect(of('sum', [0, 0, 0])).toBe(0);
    expect(of('sum', [null, null, null])).toBeNull();
  });

  it('a percentage is never added up', () => {
    const how = changeHow({ ...COUNTED, source: 'typed' }, { unit: 'percent' });
    expect(how.combine).toBe('average');
    expect(changeHow({ ...how, combine: 'latest' }, { unit: 'percent' }).combine).toBe('latest');
  });

  it('sends its value and never a count, and nothing about the measure when it did not change', () => {
    const typed = { ...COUNTED, source: 'typed' as const, unit: 'percent' as const, combine: 'average' as const };
    const k = kpi({});
    expect(howWrite(k, COUNTED)).toBeNull();
    expect(howWrite(k, typed)).toEqual(typed);
    expect(howWrite(kpi(typed), typed)).toBeNull();
    const form = { ...formOf(null), per: 'quarter' as const };
    form.value.q1 = '90';
    form.count.q1 = '7'; // left from before: a typed KPI's form shows no count box, so nothing in it may be sent
    expect(formProblems(form, false, true)).toEqual([]);
    expect(writesOf(form, measuredAs(k, typed), false)).toEqual([{ period: 'q1', values: { value: 90 } }]);
  });
});

describe('the result form', () => {
  const held = { id: 'r', version: 3, value: 1200, as_of: '2027-01-10', final: false, note: null };
  it('takes a number written with commas, and only what changed is sent', () => {
    const first = { ...emptyResult(null, '2027-01-12'), value: '1,250.50' };
    expect(resultProblems(first, '2027-01-01', '2027-01-12', false)).toEqual([]);
    expect(resultValues(first, null)).toEqual({ value: '1250.50', as_of: '2027-01-12' });
    expect(resultValues(emptyResult(held, '2027-01-12'), held)).toBeNull();
    expect(resultValues({ ...emptyResult(held, '2027-01-12'), value: '1300' }, held)).toEqual({ value: '1300' });
  });
  it('an emptied result is refused, never sent as 0', () => {
    const f = { ...emptyResult(held, '2027-01-12'), value: '' };
    expect(resultProblems(f, '2027-01-01', '2027-01-12', false)).toEqual(['value']);
  });
  it('refuses a day outside the month so far', () => {
    const f = { ...emptyResult(null, '2027-01-12'), value: '5' };
    expect(resultProblems({ ...f, asOf: '2027-01-13' }, '2027-01-01', '2027-01-12', false)).toEqual(['asOf']);
    expect(resultProblems({ ...f, asOf: '2026-12-31' }, '2027-01-01', '2027-01-12', false)).toEqual(['asOf']);
  });
  it('asks for a reason for Final and for a month in an issued report, and not otherwise', () => {
    const f = { ...emptyResult(held, '2027-01-12'), value: '1300' };
    expect(reasonNeeded(f, held, false)).toBe(false);
    expect(reasonNeeded({ ...f, final: true }, held, false)).toBe(true);
    expect(reasonNeeded(f, { ...held, final: true }, false)).toBe(true);
    expect(reasonNeeded(f, held, true)).toBe(true);
    expect(reasonNeeded(emptyResult(held, '2027-01-12'), held, true)).toBe(false);
  });
});

it('a figure is written in its unit, and one nobody typed is a dash', () => {
  expect(kpiFigure(88.5, { measure: 'typed', unit: 'percent' }, 'en')).toBe('88.5%');
  expect(kpiFigure(1200, { measure: 'typed', unit: 'sar' }, 'ar')).toBe('1,200');
  expect(kpiFigure(null, { measure: 'typed', unit: 'number' }, 'en')).toBe('—');
  expect(kpiFigure(0, { measure: 'typed', unit: 'number' }, 'en')).toBe('0');
  const t = (k: string, v: { name: string }) => `${k}:${v.name}`;
  expect(kpiName('X', { measure: 'typed', unit: 'sar' }, t)).toBe('inSar:X');
  expect(kpiName('X', { measure: 'typed', unit: 'percent' }, t)).toBe('X');
});

describe('KPI pace', () => {
  const row = (over: Partial<PaceRow>): PaceRow => ({
    id: 't:typed',
    target_id: 't',
    plan_id: 'p',
    category_id: 'c',
    code: 'SAT',
    name_en: 'Made-up satisfaction',
    name_ar: 'رضا تجريبي',
    measure: 'typed',
    unit: 'percent',
    direction: 'higher',
    department_id: 'd',
    department_en: 'Made-up',
    department_ar: null,
    target: 90,
    actual: null,
    pace: null,
    status: 'not_measured',
    result: null,
    can_type: true,
    responsible: null,
    daily: [],
    initiatives: [],
    ...over,
  });
  let root: Root | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
  });
  const show = (rows: PaceRow[]) => {
    const answer = {
      month: '2027-01-01',
      today: '2027-01-12',
      working_days: 21,
      days_passed: 8,
      share: 0.38,
      bands: { on_track: 90, at_risk: 70 },
      years: [2027],
      can_edit: false,
      draft_hidden: 0,
      can_see_projects: false,
      days: [],
      counts: { on_track: 0, at_risk: 0, behind: 0 },
      rows,
    } as PaceAnswer;
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    act(() =>
      root!.render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
          <KpiPace answer={answer} month="2027-01" />
        </NextIntlClientProvider>,
      ),
    );
    return host;
  };

  it('a month nobody typed shows a dash and the way to type it, and no curve', () => {
    const c = show([row({})]);
    expect(c.querySelector('[data-pace-actual]')?.textContent).toBe('—');
    expect(c.querySelector('[data-pace-chart]')).toBeNull();
    const way = c.querySelector<HTMLButtonElement>('[data-result-type]')!;
    expect(way.getAttribute('aria-label')).toBe('Type the result of Made-up satisfaction');
    act(() => way.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('January 2027');
  });

  it('a typed month shows its day and state, and a reader has no way to change it', () => {
    const c = show([
      row({
        actual: 88,
        pace: 98,
        status: 'on_track',
        can_type: false,
        result: { id: 'r', version: 1, value: 88, as_of: '2027-01-10', final: false, note: 'Made-up note' },
      }),
    ]);
    expect(c.querySelector('[data-pace-actual]')?.textContent).toBe('88%');
    expect(c.querySelector('[data-pace-typed]')?.textContent).toBe(
      'Higher is betterAs of 10 Jan 2027ProvisionalMade-up note',
    );
    expect(c.querySelector('[data-result-type]')).toBeNull();
  });
});
