/**
 * Landing 62e — department KPIs kept by clicks (the owner's orders of 22 Dec 2026; V670). The plan screen shows each
 * KPI with its target for the four quarters and the year — the sum of its months — who is Responsible and how many
 * KPIs that person holds, and the clicks an admin keeps them with: add, set targets, hide, show, remove. A new year's
 * plan starts from a copy of a plan or blank. The spreading, the limits and who may do what are the database's
 * (PCE-05): the screens draw what they were given and check a form before it is sent. Every name and figure is made up.
 * Sabotage: tests/sabotage/landing-62e.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import {
  formOf,
  formProblems,
  heldOf,
  isKpi,
  nearestPlan,
  planKpisOf,
  quarterOf,
  splitKpis,
  spread,
  sumsOf,
  writesOf,
  type KpiMonth,
  type PlanKpi,
  type PlanKpis as Read,
} from '../../../src/modules/perf/kpis';
import { startsOf, TargetsScreen } from '../../../src/modules/perf/screens/TargetsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { PlanKpis } = await import('../../../src/modules/perf/screens/PlanKpis');

const month = (m: number, count: number, value: number | null = null): KpiMonth => ({
  id: `m${m}`,
  month: m,
  count,
  value,
  version: 1,
});
const kpi = (over: Partial<PlanKpi> & { code: string }): PlanKpi => ({
  source: 'counted',
  unit: 'number',
  direction: 'higher',
  combine: 'sum',
  source_fixed: null,
  category_id: `c-${over.code}`,
  name_en: `Made-up ${over.code.toLowerCase()}`,
  name_ar: `تجريبي ${over.code}`,
  parent_code: null,
  has_deal_value: false,
  active: true,
  hidden: false,
  responsible: null,
  months: [],
  ...over,
});
// fourteen over the year, as the database spreads it, with the first quarter then set to nine
const YEAR = [3, 3, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1];
const DEALS = kpi({
  code: 'DEALS',
  has_deal_value: true,
  responsible: 'u1',
  months: YEAR.map((n, i) => month(i + 1, n, i === 11 ? 83333.37 : 83333.33)),
});
const VISITS = kpi({ code: 'VISITS', months: [month(10, 4), month(11, 3), month(12, 3)], hidden: true });
const FREE = kpi({ code: 'FREE' });
const RETIRED = kpi({ code: 'RETIRED', active: false });
const read = (over: Partial<Read> = {}): Read => ({
  plan_id: 'p1',
  year: 2026,
  status: 'active',
  max_responsible: 3,
  can_edit: true,
  can_assign: true,
  held: [{ person_id: 'u1', count: 2 }],
  kpis: [DEALS, VISITS, FREE, RETIRED],
  ...over,
});
const person = (id: string, en_: string, ar_: string) => ({
  id,
  full_name_en: en_,
  full_name_ar: ar_,
  nickname_en: null,
  nickname_ar: null,
  display_name_en: null,
  display_name_ar: null,
  job_title_en: null,
  job_title_ar: null,
  department_id: 'd1',
  team_id: null,
  manager_id: null,
  avatar_color: null,
  avatar_file_id: null,
  account: 'team_member',
});
const people = [person('u1', 'Test Person One', 'شخص تجريبي ١')];
const draw = (r: Read, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? en : ar) as never} timeZone="Asia/Riyadh">
      <PlanKpis read={r} people={people as never} />
    </NextIntlClientProvider>,
  );
const rowOf = (html: string, code: string) => {
  const from = html.indexOf(`data-kpi="${code}"`);
  if (from < 0) return '';
  const next = html.indexOf('data-kpi="', from + 10);
  return html.slice(from, next < 0 ? undefined : next);
};

describe('a quarter and the year are the sum of their months', () => {
  it('puts each month in its quarter', () => {
    expect([1, 3, 4, 6, 7, 9, 10, 12].map(quarterOf)).toEqual(['q1', 'q1', 'q2', 'q2', 'q3', 'q3', 'q4', 'q4']);
  });
  it('adds a KPI up by quarter and for the year, the deal value to the halala', () => {
    const s = sumsOf(DEALS);
    expect([s.q1.count, s.q2.count, s.q3.count, s.q4.count, s.year.count]).toEqual([9, 3, 3, 3, 18]);
    expect(s.q1.value).toBe(249999.99);
    expect(s.q4.value).toBe(250000.03);
    expect(s.year.value, 'twelve months of 83,333.33 and one remainder make a round million').toBe(1000000);
  });
  it('leaves a quarter with no month at nothing, and a value at none where no month has one', () => {
    const s = sumsOf(VISITS);
    expect(s.q1).toEqual({ count: 0, value: null });
    expect(s.q4).toEqual({ count: 10, value: null });
    expect(s.year).toEqual({ count: 10, value: null });
  });
  it('previews how a count is spread: evenly, the extra ones first', () => {
    expect(spread(10, 3)).toEqual([4, 3, 3]);
    expect(spread(14, 12)).toEqual([2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(spread(0, 3)).toEqual([0, 0, 0]);
  });
});

describe('what is a KPI, and what can become one', () => {
  it('calls a category a KPI once a month has a target', () => {
    expect([DEALS, VISITS, FREE].map(isKpi)).toEqual([true, true, false]);
  });
  it('offers the categories in use with no target as new KPIs, never an archived one', () => {
    const { kpis, free } = splitKpis(read().kpis);
    expect(kpis.map((k) => k.code)).toEqual(['DEALS', 'VISITS']);
    expect(free.map((k) => k.code)).toEqual(['FREE']);
  });
  it('says how many KPIs a person holds in the year, against the limit', () => {
    expect(heldOf(read(), 'u1')).toEqual({ held: 2, max: 3 });
    expect(heldOf(read(), 'u9')).toEqual({ held: 0, max: 3 });
    expect(heldOf(read(), null)).toBeNull();
  });
});

describe('the targets form is checked before it is sent', () => {
  it('opens on what the KPI holds today', () => {
    const f = formOf(DEALS);
    expect(f.per).toBe('quarter');
    expect(f.count).toEqual({ q1: '9', q2: '3', q3: '3', q4: '3', year: '18' });
    expect(f.value.year).toBe('1000000');
    expect(formOf(null).count).toEqual({ q1: '', q2: '', q3: '', q4: '', year: '' });
  });
  it('refuses a count that is not a whole number, and a deal value that is not a number', () => {
    const f = formOf(DEALS);
    expect(formProblems(f, true)).toEqual([]);
    expect(formProblems({ ...f, count: { ...f.count, q2: '2.5' } }, true)).toEqual([
      { period: 'q2', field: 'count', problem: 'number' },
    ]);
    expect(formProblems({ ...f, count: { ...f.count, q3: 'ten' } }, true)[0]?.period).toBe('q3');
    expect(formProblems({ ...f, value: { ...f.value, q1: '1,000' } }, true)).toEqual([
      { period: 'q1', field: 'value', problem: 'number' },
    ]);
  });
  it('takes an empty quarter as nothing, but needs a figure for the year', () => {
    const f = formOf(null);
    expect(formProblems(f, false), 'four empty quarters are four zeros').toEqual([]);
    expect(formProblems({ ...f, per: 'year' }, false)).toEqual([{ period: 'year', field: 'count', problem: 'need' }]);
  });
  it('does not check a deal value on a category that carries none', () => {
    const f = formOf(null);
    expect(formProblems({ ...f, value: { ...f.value, q1: 'abc' } }, false)).toEqual([]);
  });
  it('sends only the quarters whose figures changed, and only the figure that changed', () => {
    const f = formOf(DEALS);
    expect(writesOf(f, DEALS, true), 'nothing changed, nothing sent').toEqual([]);
    expect(writesOf({ ...f, count: { ...f.count, q2: '6' } }, DEALS, true)).toEqual([
      { period: 'q2', values: { count: 6 } },
    ]);
    expect(writesOf({ ...f, value: { ...f.value, q3: '' } }, DEALS, true), 'an emptied value is sent as none').toEqual([
      { period: 'q3', values: { value: null } },
    ]);
  });
  it('sends the year alone when the target is for the whole year', () => {
    const f = { ...formOf(DEALS), per: 'year' as const };
    expect(writesOf({ ...f, count: { ...f.count, year: '24' } }, DEALS, true)).toEqual([
      { period: 'year', values: { count: 24 } },
    ]);
  });
  it('sends every quarter that has a figure for a new KPI, and never a deal value the category does not carry', () => {
    const f = formOf(null);
    const typed = { ...f, count: { ...f.count, q1: '5', q4: '2' }, value: { ...f.value, q1: '900' } };
    expect(writesOf(typed, null, false)).toEqual([
      { period: 'q1', values: { count: 5 } },
      { period: 'q2', values: { count: 0 } },
      { period: 'q3', values: { count: 0 } },
      { period: 'q4', values: { count: 2 } },
    ]);
    expect(writesOf(typed, null, true)[0]).toEqual({ period: 'q1', values: { count: 5, value: 900 } });
  });
});

describe('the read is held as numbers', () => {
  it('turns the database answer into the page shape, and nothing into null', () => {
    expect(planKpisOf(null)).toBeNull();
    const r = planKpisOf({
      plan_id: 'p1',
      year: 2027,
      status: 'draft',
      max_responsible: 3,
      can_edit: true,
      can_assign: false,
      held: [],
      kpis: [{ ...FREE, months: [{ id: 'm', month: 2, count: '4', value: '12.50', version: 1 }] }],
    });
    expect(r?.kpis[0]?.months[0]).toEqual({ id: 'm', month: 2, count: 4, value: 12.5, version: 1 });
    expect(r?.can_assign).toBe(false);
  });
});

describe('the plan screen: KPIs by quarter', () => {
  it('lists each KPI with its four quarters and its year', () => {
    const html = draw(read());
    const deals = rowOf(html, 'DEALS');
    expect(deals).toContain('Made-up deals');
    for (const [p, n] of [
      ['q1', 9],
      ['q2', 3],
      ['q3', 3],
      ['q4', 3],
      ['year', 18],
    ] as const)
      expect(deals, `${p} shows ${n}`).toMatch(new RegExp(`data-kpi-period="${p}"[\\s\\S]*?data-kpi-count="${n}"`));
    expect(deals, 'the deal value of the year').toContain('SAR 1,000,000');
    expect(html, 'a category with no target is not in the list').not.toContain('data-kpi="FREE"');
  });
  it('names who is Responsible with how many KPIs they hold, or says nobody is', () => {
    const html = draw(read());
    expect(rowOf(html, 'DEALS')).toMatch(/data-kpi-responsible[^>]*>Test Person One · 2 of 3</);
    expect(rowOf(html, 'VISITS')).toMatch(/data-kpi-responsible[^>]*>Nobody is Responsible yet</);
    expect(rowOf(draw(read(), 'ar'), 'DEALS')).toMatch(/data-kpi-responsible[^>]*>شخص تجريبي ١ · 2 من 3</);
  });
  it('marks a hidden KPI and offers Show for it, Hide for the others', () => {
    const html = draw(read());
    expect(rowOf(html, 'VISITS')).toContain('data-kpi-hidden=""');
    expect(rowOf(html, 'VISITS')).toMatch(/data-kpi-hidden-chip[^>]*>.*?Hidden/);
    expect(rowOf(html, 'VISITS')).toContain('data-kpi-act="show"');
    expect(rowOf(html, 'VISITS')).not.toContain('data-kpi-act="hide"');
    expect(rowOf(html, 'DEALS')).toContain('data-kpi-act="hide"');
    expect(rowOf(html, 'DEALS')).not.toContain('data-kpi-hidden=""');
  });
  it('gives each action a name that says which KPI it is for', () => {
    const deals = rowOf(draw(read()), 'DEALS');
    expect(deals).toContain('aria-label="Set the targets of Made-up deals"');
    expect(deals).toContain('aria-label="Hide Made-up deals"');
    expect(deals).toContain('aria-label="Remove Made-up deals"');
  });
  it('offers nothing to change to a reader who may not edit', () => {
    const html = draw(read({ can_edit: false }));
    expect(html).not.toContain('data-kpi-add');
    expect(html).not.toContain('data-kpi-act=');
    expect(html, 'the figures are still read').toContain('data-kpi="DEALS"');
  });
  it('greys Add a KPI and says why when every category in use is one already', () => {
    const none = draw(read({ kpis: [DEALS, VISITS] }));
    expect(none).toMatch(/<button[^>]*disabled=""[^>]*data-kpi-add|<button[^>]*data-kpi-add[^>]*disabled=""/);
    expect(none).toMatch(/data-kpi-add-why[^>]*>Every category in use is already a KPI/);
    const some = draw(read());
    expect(some).not.toContain('data-kpi-add-why');
    expect(some).not.toMatch(/<button[^>]*data-kpi-add[^>]*disabled=""/);
  });
  it('says in words when there is no KPI, and when there is not even a category', () => {
    expect(draw(read({ kpis: [FREE] }))).toContain('No KPI yet. Add one from a category.');
    expect(draw(read({ kpis: [] }))).toContain('This plan has no category yet.');
  });
});

describe('a new plan starts from a copy, or blank', () => {
  const plan = (id: string, department_id: string, year: number) => ({
    id,
    department_id,
    year,
    name: `${department_id} ${year}`,
    status: 'draft',
    categories: 3,
    kpis: 2,
  });
  const plans = [plan('a25', 'd1', 2025), plan('a26', 'd1', 2026), plan('a28', 'd1', 2028), plan('b26', 'd2', 2026)];
  it("finds the department's nearest plan: the latest earlier year, else the earliest later one", () => {
    expect(nearestPlan(plans, 'd1', 2027)?.id).toBe('a26');
    expect(nearestPlan(plans, 'd1', 2024)?.id).toBe('a25');
    expect(nearestPlan(plans, 'd2', 2027)?.id).toBe('b26');
    expect(nearestPlan(plans, 'd3', 2027)).toBeNull();
  });
  it('opens on a copy of the nearest plan, then any other plan, and always offers blank last', () => {
    expect(startsOf(plans, 'd1', 2027)).toEqual(['a26', 'a25', 'a28', 'b26', 'blank']);
  });
  it('opens on the starting categories for a department with no plan, with blank and the other plans still offered', () => {
    expect(startsOf(plans, 'd3', 2027)).toEqual(['seed', 'a25', 'a26', 'a28', 'b26', 'blank']);
    expect(startsOf([], 'd3', 2027)).toEqual(['seed', 'blank']);
  });
  it('shows each plan in the list with its status and how many KPIs it has', () => {
    const dept = {
      id: 'd1',
      code: 'x',
      name_en: 'Made-up sales',
      name_ar: 'مبيعات تجريبية',
      head_person_id: null,
      active: true,
      version: 1,
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en as never} timeZone="Asia/Riyadh">
        <TargetsScreen
          plans={
            [
              { ...plan('a26', 'd1', 2026), status: 'active' },
              { ...plan('a27', 'd1', 2027), kpis: 0 },
            ] as never
          }
          departments={[dept] as never}
          year={2026}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toMatch(
      /data-plan-row="a26"[\s\S]*?data-plan-row-status="active"[\s\S]*?Active[\s\S]*?data-plan-row-kpis="2"[^>]*>2 KPIs</,
    );
    expect(html).toMatch(
      /data-plan-row="a27"[\s\S]*?data-plan-row-status="draft"[\s\S]*?Draft[\s\S]*?data-plan-row-kpis="0"[^>]*>No KPI</,
    );
  });
});
