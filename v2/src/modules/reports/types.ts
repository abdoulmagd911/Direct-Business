// What the numbered reports read (Landing 79) and the plain rules of their periods. Every figure is the database's.
import { appraisalLabel, type FunnelAnswer } from '@/modules/overview/types';
import type { Measure, PaceStatus, TypedUnit } from '@/modules/perf/pace';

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
  /** The first day of the year it stands in: January, or the appraisal year's own. */
  year_start: string;
  status: 'draft' | 'issued';
  number: string | null;
  due_on: string;
  issued_on: string | null;
  person_id: string;
  sections: number;
  /** 1 as first issued, 2 its first correction (V770). */
  edition: number;
  /** A later version was issued in its place. */
  replaced: boolean;
};

export type ReportsAnswer = {
  year: number;
  years: number[];
  /** The day each appraisal year starts. */
  starts: Record<string, string>;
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
  measure: Measure;
  /** A typed KPI's unit (Landing 62f); a report issued before it has none. */
  unit?: TypedUnit | null;
  /** For a typed KPI: how many of the period's months have a result, and whether any of them may still change. */
  measured?: number | null;
  months?: number | null;
  provisional?: boolean | null;
  person_id: string | null;
  target: number;
  actual: number | null;
  pace: number | null;
  status: PaceStatus;
};
export type IndicatorSource = 'revenue' | 'cost' | 'profit' | 'bookings' | 'kpi_count' | 'kpi_value' | 'typed';
export type IndicatorRow = Named & {
  id: string;
  source: IndicatorSource;
  percent: boolean;
  /** As a KPI's row, when it reads a typed KPI; `provisional` also on Finance's money while a cost is not known. */
  unit?: TypedUnit | null;
  measured?: number | null;
  months?: number | null;
  provisional?: boolean | null;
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

/** `as_of`: on a correction, the day of the report whose pipeline it keeps (V777). */
export type PipelineData = { boards: FunnelAnswer[]; as_of?: string };

type Of<T extends string, D> = { type: T; data: D | null };
export type SectionData =
  | Of<'results', { now: Money; before: Money }>
  | Of<'kpi_pace', { rows: KpiRow[] }>
  | Of<'pipeline', PipelineData>
  | Of<'achievements', AchievementsData>
  | Of<'challenges' | 'next_targets' | 'notes', { lines: Line[] }>
  | Of<'plan_indicators', { rows: IndicatorRow[] }>
  | Of<'finance_summary', Money>;
export type SectionType = SectionData['type'];
/** `closed`: this reader may not open the page the section's figures come from. */
export type Section = Named & { id: string; page: string | null; closed: boolean } & SectionData;

type Measured = { target: number | null; actual: number | null };
type LineSays = Omit<Line, 'id' | 'body'>;
type AchievementSays = { en: string; ar: string | null; on: string };
/** `before` and `after` are null where the thing itself was not there: `how` says which. */
type Moved<K extends string, I, V> = { kind: K; item: I; before: V | null; after: V | null };
/** One thing a later reading of a report says differently from an earlier one (V773). */
export type Change = Named & { type: SectionType; section: string; how: 'changed' | 'added' | 'removed' } & (
    | Moved<'section', object, true>
    | Moved<
        'figure',
        { figure: 'revenue' | 'cost' | 'profit' | 'units'; at?: 'now' | 'before'; month?: string },
        number
      >
    | Moved<
        'measure',
        Named & {
          source: IndicatorSource | null;
          measure: Measure | null;
          unit: TypedUnit | null;
          percent: boolean | null;
        },
        Measured
      >
    | Moved<'total', object, number>
    | Moved<'achievement', object, AchievementSays>
    | Moved<'line', { body: string }, LineSays>
  );

export type Report = {
  id: string;
  version: number;
  status: 'draft' | 'issued';
  from: string;
  to: string;
  year: number;
  year_start: string;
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
  /** Which version it is: 1 as first issued, 2 its first correction (V770). */
  edition: number;
  /** Why it corrects the version before. */
  reason: string | null;
  /** The version it corrects, and what this one says differently. */
  corrects: { id: string; number: string; changes: Change[] } | null;
  /** The version issued in its place. */
  replaced_by: { id: string; number: string; issued_on: string } | null;
  /** The draft that corrects it, for those who write reports. */
  correction: string | null;
  can_correct: boolean;
  /** What the same pages say today, on an issued report that still stands. */
  since: Change[] | null;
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

/** The day a year starts: in January, or when the database answers for the appraisal's (April until told). */
function yearStart(kind: Pick<Kind, 'follows'>, year: number, starts: Record<string, string>): string {
  const own = kind.follows === 'appraisal';
  return (own && starts[year]) || `${year}-${own ? '04' : '01'}-01`;
}

/** The day the year after starts. */
export function nextYearStart(kind: Pick<Kind, 'follows'>, year: number, starts: Record<string, string> = {}): string {
  const own = kind.follows === 'appraisal';
  return (own && starts[year + 1]) || addMonths(yearStart(kind, year, starts), 12);
}

/**
 * The first day of each period a kind has in a year: the year starts in January, or on the day the database answers for
 * the appraisal's (`starts` of `api.reports`, V743) and runs to the day the next one starts.
 */
export function periodsOf(
  kind: Pick<Kind, 'months' | 'follows'>,
  year: number,
  starts: Record<string, string> = {},
): string[] {
  const next = nextYearStart(kind, year, starts);
  const out: string[] = [];
  for (let day = yearStart(kind, year, starts); day < next; day = addMonths(day, kind.months)) out.push(day);
  return out;
}

/** Where a period stands: its year's name, and its place in it (1 for the first quarter or half). */
export function placeOf(
  kind: Pick<Kind, 'months' | 'follows'>,
  from: string,
  /** The first day of the year the period stands in, as the database answers it. */
  yearStart?: string,
): { year: string; nth: number } {
  const start = Number(yearStart?.slice(5, 7) ?? (kind.follows === 'appraisal' ? 4 : 1));
  const month = Number(from.slice(5, 7));
  const year = yearStart ? Number(yearStart.slice(0, 4)) : Number(from.slice(0, 4)) - (month < start ? 1 : 0);
  const months = (Number(from.slice(0, 4)) - year) * 12 + month - start;
  return {
    year: kind.follows === 'appraisal' ? `\u2066${appraisalLabel(year, yearStart)}\u2069` : String(year),
    nth: Math.floor(months / kind.months) + 1,
  };
}

/**
 * The period New report offers first: the last one that is over and has no report, else the first free one. A period is
 * over with its year at the latest (V596): `next` is the day the year after starts.
 */
export function nextPeriod(free: string[], months: number, today: string, next = '9999-01-01'): string | undefined {
  return [...free].reverse().find((p) => next <= today || addMonths(p, months) <= today) ?? free[0];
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
