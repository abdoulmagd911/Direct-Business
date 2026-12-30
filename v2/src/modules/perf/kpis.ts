/**
 * Department KPIs kept by clicks (Landing 62e, V670): the arithmetic the plan screen's KPI section shows and the
 * checks its forms make before anything is sent. A KPI is a plan's category with targets; the month rows are the one
 * place a target is kept, so a quarter and the year are sums of months.
 */

import type { TypedUnit } from './pace';

export type KpiMonth = { id: string; month: number; count: number; value: number | null; version: number };

/** How a KPI is measured (Landing 62f, V570): counted from achievements, or typed once a month in a unit. */
export type How = {
  source: 'counted' | 'typed';
  unit: TypedUnit;
  direction: 'higher' | 'lower';
  /** How a typed KPI's months make a quarter: added up, the latest, or the average. */
  combine: 'sum' | 'latest' | 'average';
};

export const COUNTED: How = { source: 'counted', unit: 'number', direction: 'higher', combine: 'sum' };

export const howOf = (k: PlanKpi | null): How =>
  k ? { source: k.source, unit: k.unit, direction: k.direction, combine: k.combine } : { ...COUNTED };

/** The ways a unit's months may combine: percentages are never added up. */
export const combinesOf = (unit: TypedUnit): How['combine'][] =>
  unit === 'percent' ? ['average', 'latest'] : ['sum', 'average', 'latest'];

/** The choice with one part changed, kept to what may stand together. */
export function changeHow(how: How, part: Partial<How>): How {
  const next = { ...how, ...part };
  return combinesOf(next.unit).includes(next.combine) ? next : { ...next, combine: 'average' };
}

/** The KPI as it will stand once the choice is saved: between counted and typed, its targets start again (V570). */
export const measuredAs = (k: PlanKpi, how: How): PlanKpi => ({
  ...k,
  ...how,
  months: k.source === how.source ? k.months : [],
});

/** What is sent when the choice differs from what the KPI holds, or null. */
export function howWrite(k: PlanKpi, how: How): Partial<How> | null {
  if (how.source === 'counted') return k.source === 'counted' ? null : { source: 'counted' };
  const now = howOf(k);
  return (Object.keys(how) as (keyof How)[]).every((p) => how[p] === now[p]) ? null : how;
}

export type PlanKpi = How & {
  /** Why it can no longer change between counted and typed: something sits under it, or the app logs under it. */
  source_fixed: 'achievements' | 'results' | 'app' | null;
  category_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  parent_code: string | null;
  has_deal_value: boolean;
  active: boolean;
  hidden: boolean;
  responsible: string | null;
  months: KpiMonth[];
};

/** api.plan_kpis(): every department category of a plan with its month targets. */
export type PlanKpis = {
  plan_id: string;
  year: number;
  status: string;
  max_responsible: number;
  can_edit: boolean;
  can_assign: boolean;
  held: { person_id: string; count: number }[];
  kpis: PlanKpi[];
};

export const PERIODS = ['q1', 'q2', 'q3', 'q4'] as const;
export type Quarter = (typeof PERIODS)[number];
export type Period = Quarter | 'year';

export type Sum = { count: number; value: number | null };

/** The quarter a month (1 to 12) falls in. */
export const quarterOf = (month: number): Quarter => PERIODS[Math.min(3, Math.max(0, Math.floor((month - 1) / 3)))]!;

const add = (a: Sum, m: KpiMonth): Sum => ({
  count: a.count + m.count,
  // halalas are added as whole numbers, so twelve months of 83,333.33 never drift
  value: m.value === null ? a.value : Math.round(((a.value ?? 0) + m.value) * 100) / 100,
});

/** A typed KPI's target over some months, as the database reads it (perf.typed_figure). */
function typedTarget(months: KpiMonth[], combine: How['combine']): number | null {
  const held = months.filter((m) => m.value !== null).sort((a, b) => a.month - b.month);
  if (held.length === 0) return null;
  if (combine === 'latest') return held[held.length - 1]!.value;
  const total = held.reduce((sum, m) => sum + Math.round(m.value! * 100), 0);
  return combine === 'sum' ? total / 100 : Math.round(total / held.length) / 100;
}

/**
 * A KPI's target for each quarter and for the year: the sum of its months, or for a typed KPI as its months combine. A
 * value is null where no month has one.
 */
export function sumsOf(kpi: PlanKpi): Record<Period, Sum> {
  const out: Record<Period, Sum> = {
    q1: { count: 0, value: null },
    q2: { count: 0, value: null },
    q3: { count: 0, value: null },
    q4: { count: 0, value: null },
    year: { count: 0, value: null },
  };
  if (kpi.source === 'typed') {
    for (const q of PERIODS)
      out[q].value = typedTarget(
        kpi.months.filter((m) => quarterOf(m.month) === q),
        kpi.combine,
      );
    out.year.value = typedTarget(kpi.months, kpi.combine);
    return out;
  }
  for (const m of kpi.months) {
    const q = quarterOf(m.month);
    out[q] = add(out[q], m);
    out.year = add(out.year, m);
  }
  return out;
}

/** A category is a KPI once it has a target in any month. */
export const isKpi = (kpi: PlanKpi): boolean => kpi.months.length > 0;

/** The plan's KPIs, and the categories that could become one (in use, with no target yet). */
export function splitKpis(all: PlanKpi[]): { kpis: PlanKpi[]; free: PlanKpi[] } {
  return { kpis: all.filter(isKpi), free: all.filter((k) => !isKpi(k) && k.active) };
}

/** How a count is spread over the months of a period: evenly, the extra ones to the earlier months. */
export function spread(count: number, months: number): number[] {
  const base = Math.floor(count / months);
  const extra = count % months;
  return Array.from({ length: months }, (_, i) => base + (i < extra ? 1 : 0));
}

export type TargetForm = {
  /** 'quarter': four figures, one a quarter. 'year': one figure spread over the twelve months. */
  per: 'quarter' | 'year';
  count: Record<Period, string>;
  value: Record<Period, string>;
};

const text = (n: number | null): string => (n === null ? '' : String(n));

/** The form a KPI's targets open in: what each quarter and the year hold today. */
export function formOf(kpi: PlanKpi | null): TargetForm {
  const blank = { q1: '', q2: '', q3: '', q4: '', year: '' };
  if (!kpi) return { per: 'quarter', count: { ...blank }, value: { ...blank } };
  const s = sumsOf(kpi);
  const each = (pick: (x: Sum) => number | null) =>
    ({
      q1: text(pick(s.q1)),
      q2: text(pick(s.q2)),
      q3: text(pick(s.q3)),
      q4: text(pick(s.q4)),
      year: text(pick(s.year)),
    }) as Record<Period, string>;
  return { per: 'quarter', count: each((x) => x.count), value: each((x) => x.value) };
}

export const isCount = (s: string): boolean => /^[0-9]{1,7}$/.test(s.trim());
export const isValue = (s: string): boolean => /^[0-9]{1,11}(\.[0-9]{1,2})?$/.test(s.trim());

/** The periods the form sends: the four quarters, or the year alone. */
export const periodsOf = (f: TargetForm): Period[] => (f.per === 'year' ? ['year'] : [...PERIODS]);

export type FormProblem = { period: Period; field: 'count' | 'value'; problem: 'need' | 'number' };

/**
 * The boxes that cannot be sent. A count is a whole number (an empty box in a quarter is 0; the year needs one); a
 * deal value, where the category carries one, is a number with at most two decimals, or empty for none.
 */
export function formProblems(f: TargetForm, dealValue: boolean, typed = false): FormProblem[] {
  const bad: FormProblem[] = [];
  for (const p of periodsOf(f)) {
    if (typed) {
      const v = f.value[p].trim();
      if (v === '' && p === 'year') bad.push({ period: p, field: 'value', problem: 'need' });
      else if (v !== '' && !isValue(v)) bad.push({ period: p, field: 'value', problem: 'number' });
      continue;
    }
    const c = f.count[p].trim();
    if (c === '' && p === 'year') bad.push({ period: p, field: 'count', problem: 'need' });
    else if (c !== '' && !isCount(c)) bad.push({ period: p, field: 'count', problem: 'number' });
    const v = f.value[p].trim();
    if (dealValue && v !== '' && !isValue(v)) bad.push({ period: p, field: 'value', problem: 'number' });
  }
  return bad;
}

export type PeriodWrite = { period: Period; values: { count?: number; value?: number | null } };

/**
 * What the form sends: one write per period whose figures differ from what the KPI holds. A deal value is sent only
 * for a category that carries one; an emptied one is sent as null (no value target). A typed KPI has only its value.
 */
export function writesOf(f: TargetForm, kpi: PlanKpi | null, dealValue: boolean): PeriodWrite[] {
  const now = kpi ? sumsOf(kpi) : null;
  const out: PeriodWrite[] = [];
  for (const p of periodsOf(f)) {
    const values: PeriodWrite['values'] = {};
    const typed = kpi?.source === 'typed';
    const count = f.count[p].trim() === '' ? 0 : Number(f.count[p]);
    if (!typed && (!now || now[p].count !== count)) values.count = count;
    if (dealValue || typed) {
      const value = f.value[p].trim() === '' ? null : Number(f.value[p]);
      if (!now ? value !== null : now[p].value !== value) values.value = value;
    }
    if (Object.keys(values).length) out.push({ period: p, values });
  }
  return out;
}

/** How many KPIs a person is Responsible for in the plan's year, as "2 of 3". */
export function heldOf(read: PlanKpis, person: string | null): { held: number; max: number } | null {
  if (!person) return null;
  return { held: read.held.find((h) => h.person_id === person)?.count ?? 0, max: read.max_responsible };
}

/** api.plan_kpis() as the page holds it, or null when the plan is not the reader's to see. */
export function planKpisOf(raw: unknown): PlanKpis | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PlanKpis>;
  return {
    plan_id: String(r.plan_id ?? ''),
    year: Number(r.year ?? 0),
    status: String(r.status ?? 'draft'),
    max_responsible: Number(r.max_responsible ?? 0),
    can_edit: r.can_edit === true,
    can_assign: r.can_assign === true,
    held: Array.isArray(r.held) ? r.held : [],
    kpis: (Array.isArray(r.kpis) ? r.kpis : []).map((k) => ({
      ...k,
      source: k.source ?? 'counted',
      unit: k.unit ?? 'number',
      direction: k.direction ?? 'higher',
      combine: k.combine ?? 'sum',
      source_fixed: k.source_fixed ?? null,
      months: (k.months ?? []).map((m) => ({
        ...m,
        count: Number(m.count),
        value: m.value === null || m.value === undefined ? null : Number(m.value),
      })),
    })),
  };
}

/** What a new year's plan starts from: a plan to copy, or nothing. */
export type PlanStart = { kind: 'copy'; from: string } | { kind: 'blank' };

/**
 * The plan a department's new year is offered as a copy of: its own nearest plan — the latest earlier year, else the
 * earliest later one — or null when the department has none.
 */
export function nearestPlan<P extends { id: string; department_id: string; year: number }>(
  plans: P[],
  department: string,
  year: number,
): P | null {
  const own = plans.filter((p) => p.department_id === department && p.year !== year);
  const earlier = own.filter((p) => p.year < year).sort((a, b) => b.year - a.year);
  const later = own.filter((p) => p.year > year).sort((a, b) => a.year - b.year);
  return earlier[0] ?? later[0] ?? null;
}
