// What the numbered reports read (Landing 79) and the plain rules of their periods. Every figure is the database's.
import { appraisalLabel, type FunnelAnswer } from '@/modules/overview/types';
import type { PaceStatus } from '@/modules/perf/pace';

type Named = { name_en: string | null; name_ar: string | null };

export type Kind = Named & {
  id: string;
  /** How many months a report of this kind covers. */
  months: number;
  /** The year it follows: the department's (January) or the appraisal's (April). */
  follows: 'department' | 'appraisal';
  due_day: number;
  pdf: boolean;
  pptx: boolean;
  csv: boolean;
  english: boolean;
  arabic: boolean;
  shown: boolean;
  version: number;
};
export type Format = 'pdf' | 'pptx' | 'csv';
export const FORMATS: Format[] = ['pdf', 'pptx', 'csv'];

export type ReportRow = {
  id: string;
  kind_id: string;
  from: string;
  to: string;
  year: number;
  status: 'draft' | 'issued';
  number: string | null;
  due_on: string;
  issued_on: string | null;
  person_id: string;
  sections: number;
};

export type ReportsAnswer = {
  year: number;
  years: number[];
  can_write: boolean;
  can_set_up: boolean;
  kinds: Kind[];
  people: string[];
  taken: { kind_id: string; from: string }[];
  rows: ReportRow[];
};

export type Money = {
  from: string;
  to: string;
  units: number;
  revenue: number;
  cost: number;
  profit: number;
  provisional: { units: number };
  months?: { month_on: string; units: number; revenue: number; cost: number; profit: number }[];
};
export type KpiRow = Named & {
  code: string;
  measure: 'count' | 'value';
  person_id: string | null;
  target: number;
  actual: number;
  pace: number | null;
  status: PaceStatus;
};
export type IndicatorSource = 'revenue' | 'cost' | 'profit' | 'bookings' | 'kpi_count' | 'kpi_value' | 'typed';
export type IndicatorRow = Named & {
  id: string;
  source: IndicatorSource;
  percent: boolean;
  finance: boolean;
  /** Its figures come from a page closed to this reader. */
  hidden: boolean;
  target: number | null;
  actual: number | null;
  pace: number | null;
  status: PaceStatus;
};
export type Line = { id: string | null; body: string; person_id: string | null; on: string | null; open: boolean };
export type AchievementsData = {
  total: number;
  categories: (Named & { code: string; count: number })[];
  rows: { id: string; number: string; on: string; en: string; ar: string | null }[];
};

type Of<T extends string, D> = { type: T; data: D | null };
export type SectionData =
  | Of<'results', { now: Money; before: Money }>
  | Of<'kpi_pace', { rows: KpiRow[] }>
  | Of<'pipeline', { tenders: FunnelAnswer; partnerships: FunnelAnswer }>
  | Of<'achievements', AchievementsData>
  | Of<'challenges' | 'next_targets' | 'notes', { lines: Line[] }>
  | Of<'plan_indicators', { rows: IndicatorRow[] }>
  | Of<'finance_summary', Money>;
export type SectionType = SectionData['type'];
/** `closed`: this reader may not open the page the section's figures come from. */
export type Section = Named & { id: string; page: string | null; closed: boolean } & SectionData;

export type Report = {
  id: string;
  version: number;
  status: 'draft' | 'issued';
  from: string;
  to: string;
  year: number;
  due_on: string;
  number: string | null;
  issued_on: string | null;
  issued_by: string | null;
  person_id: string;
  kind: Kind;
  can_write: boolean;
  /** The period is over: a draft can be issued. */
  ended: boolean;
  next_number: string | null;
  sections: Section[];
};

export type SetUpSection = Named & { id: string | null; type: SectionType; shown: boolean };
export type SetUpIndicator = Named & {
  id: string | null;
  source: IndicatorSource;
  category_code: string | null;
  percent: boolean;
  shown: boolean;
};
export type Numbering = {
  prefix: string;
  format: 'prefix_year_number' | 'year_number' | 'prefix_number';
  digits: number;
  restarts: 'year' | 'never';
  next: number;
  used: number;
  year: number;
  version: number;
};
export type SetUpAnswer = {
  kinds: (Kind & { used: boolean; sections: SetUpSection[]; indicators: SetUpIndicator[] })[];
  types: { type: SectionType; typed: boolean }[];
  kpis: { code: string; name_en: string; name_ar: string; value: boolean }[];
  numbering: Numbering;
};

/** The value in the language of the page, else the other one. */
export const pickName = (locale: string, n: Named): string =>
  (locale === 'ar' ? n.name_ar || n.name_en : n.name_en || n.name_ar) ?? '';

/** The figures a person types: a Finance figure's target, and both of a typed one's. */
export const typedFigure = (r: Pick<IndicatorRow, 'source'>) => !['kpi_count', 'kpi_value'].includes(r.source);

// ---------------------------------------------------------------- periods

const two = (n: number) => String(n).padStart(2, '0');

/** `2026-11-01`, 3 → `2027-02-01`. */
export function addMonths(day: string, by: number): string {
  const at = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + by;
  return `${Math.floor(at / 12)}-${two((at % 12) + 1)}-01`;
}

/** The first day of each period a kind has in a year: the year starts in January, or April for the appraisal's. */
export function periodsOf(kind: Pick<Kind, 'months' | 'follows'>, year: number): string[] {
  const first = `${year}-${kind.follows === 'appraisal' ? '04' : '01'}-01`;
  return Array.from({ length: 12 / kind.months }, (_, i) => addMonths(first, i * kind.months));
}

/** Where a period stands: its year's name, and its place in it (1 for the first quarter or half). */
export function placeOf(kind: Pick<Kind, 'months' | 'follows'>, from: string): { year: string; nth: number } {
  const start = kind.follows === 'appraisal' ? 4 : 1;
  const month = Number(from.slice(5, 7));
  const year = Number(from.slice(0, 4)) - (month < start ? 1 : 0);
  return {
    year: kind.follows === 'appraisal' ? `\u2066${appraisalLabel(year)}\u2069` : String(year),
    nth: Math.floor(((month - start + 12) % 12) / kind.months) + 1,
  };
}

/** The period New report offers first: the last one that is over and has no report, else the first free one. */
export function nextPeriod(free: string[], months: number, today: string): string | undefined {
  return [...free].reverse().find((p) => addMonths(p, months) <= today) ?? free[0];
}

/** Moves the item at `from` one step; at an end it stays. */
export function step<T>(list: T[], from: number, by: 1 | -1): T[] {
  const out = [...list];
  const to = from + by;
  if (from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
  [out[from], out[to]] = [out[to]!, out[from]!];
  return out;
}

/** The number a report would take, as the set-up screen shows it while it is typed. */
export function numberSample(n: Numbering): string {
  const seq = String(n.next).padStart(n.digits, '0');
  if (n.format === 'prefix_number') return `${n.prefix}-${seq}`;
  return n.format === 'year_number' ? `${n.year}-${seq}` : `${n.prefix}-${n.year}-${seq}`;
}

// ---------------------------------------------------------------- the list's address

export type ListAsked = {
  kind: string | null;
  status: 'draft' | 'issued' | null;
  by: string | null;
  view: string | null;
};

export function listHref(year: number, a: Partial<ListAsked>): string {
  const q = new URLSearchParams({ year: String(year) });
  for (const [k, v] of Object.entries(a)) if (v) q.set(k, v);
  return `/reports?${q}`;
}
