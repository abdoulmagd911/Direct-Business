// What the Overview reads (Landing 78) and the plain rules of its address and its arrangement. Every figure is the
// database's; nothing here counts anything again.
import type { Whose } from '@/modules/perf/types';
import type { Measure, PaceStatus, TypedUnit } from '@/modules/perf/pace';

export type View = 'team' | 'me';
export type Width = 'half' | 'full';
export type Scope = 'person' | 'role' | 'everyone';
/** The period a block of figures shows, up to today: this month, this quarter or this year (V890). */
export const PERIODS = ['mtd', 'qtd', 'ytd'] as const;
export type BlockPeriod = (typeof PERIODS)[number];

export type Block = {
  /** The block's key (overview.start_blocks): `today`, `waits` … A key this build does not know is left out. */
  kind: string;
  /** The name of what it shows, where that is a record with a name of its own: a Pipeline board (`board:…`, V725). */
  title_en?: string | null;
  title_ar?: string | null;
  /** A name an arrangement gives it; null = the block's own word. */
  name_en: string | null;
  name_ar: string | null;
  width: Width;
  rows: number;
  shown: boolean;
  /** Finance and the department figures each have a period of their own; the other blocks have none. */
  period?: BlockPeriod | null;
  /** The saved row's version, or null while this scope has none. */
  version: number | null;
};

export type Layout = {
  view: View;
  scope: Scope;
  role_id: string | null;
  /** Where the arrangement comes from: this person, their role, everyone, or the starting one. */
  source: Scope | 'start';
  saved: boolean;
  can_team: boolean;
  can_share: boolean;
  roles: { id: string; key: string; name_en: string; name_ar: string | null }[];
  blocks: Block[];
};

type Named = { name_en: string; name_ar: string | null };

export type TodayAnswer = {
  due_today: number;
  overdue: number;
  open: number;
  done_today: number;
  rows: {
    id: string;
    number: string;
    title: string;
    due_on: string;
    overdue: boolean;
    owner_en: string | null;
    owner_ar: string | null;
    partner_en: string | null;
    partner_ar: string | null;
  }[];
};

export type WaitKind =
  | 'appraisal_self'
  | 'appraisal_acknowledge'
  | 'appraisal_start'
  | 'appraisal_review'
  | 'appraisal_lock'
  | 'task_raised'
  | 'question'
  | 'project_start'
  | 'report_issue';

export type WaitsAnswer = {
  total: number;
  rows: {
    kind: WaitKind;
    entity: string;
    id: string;
    title: string | null;
    on: string | null;
    who_en: string | null;
    who_ar: string | null;
    /** The report that waits to be issued, on a `report_issue` row. */
    report?: ReportHead;
  }[];
};

/** A numbered report as a line shows it (Landing 79): its kind, the period it covers, its number once issued. */
export type ReportHead = {
  kind_en: string;
  kind_ar: string | null;
  months: number;
  follows: 'department' | 'appraisal';
  from: string;
  to: string;
  year: number;
  /** The first day of the year it stands in (V743). */
  year_start: string;
  number: string | null;
  status: 'draft' | 'issued';
  due_on: string;
  /** Which version of the report it is; over 1 on a correction (V770). */
  edition: number;
};
export type ReportsBlockAnswer = { rows: (ReportHead & { id: string; issued_on: string | null })[] };

export type KpiQuarterAnswer = {
  year: number;
  quarter: number;
  from: string;
  to: string;
  years: number[];
  counts: { on_track: number; at_risk: number; behind: number };
  rows: (Named & {
    id: string;
    measure: Measure;
    unit?: TypedUnit | null;
    /** For a typed KPI: how many of the quarter's months have a result. */
    measured?: number | null;
    months?: number | null;
    /** One of its typed months may still change. */
    provisional?: boolean | null;
    target: number;
    actual: number | null;
    pace: number | null;
    status: PaceStatus;
  })[];
};

export type MyKpisAnswer = {
  year: number;
  years: number[];
  /** The first and last day of the year shown, and the day each year offered starts. */
  from: string;
  to: string;
  starts: Record<string, string>;
  rows: (Named & { id: string; actual: number; target: number; pct: number | null })[];
};

/** One Pipeline board's funnel, as its own page draws it (V701, V725). */
export type FunnelAnswer = Named & {
  board: string;
  show_count: boolean;
  show_value: boolean;
  show_conversion: boolean;
  /** The cards not lost and not yet won, and their value. */
  count: number;
  value_sar: number;
  stages: (Named & {
    stage: string;
    count: number;
    value_sar: number;
    reached: number;
    /** The share of the cards that stood in the stage before and reached this one; null when none did. */
    conversion: number | null;
    /** The share of the cards that reached this stage and went on to the next; null on the last. */
    next: number | null;
  })[];
};

export type MyPipelineAnswer = {
  total: number;
  value_sar: number;
  rows: {
    id: string;
    entity: 'tender' | 'opportunity' | 'deal';
    number: string;
    title: string;
    value_sar: number | null;
    partner_en: string | null;
    partner_ar: string | null;
    stage_en: string;
    stage_ar: string;
  }[];
};

export type ProjectsAnswer = {
  total: number;
  rows: {
    id: string;
    number: string;
    name: string;
    due_on: string | null;
    status_en: string;
    status_ar: string;
    tasks: number;
    done: number;
    pct: number | null;
  }[];
};

export type LoadAnswer = {
  person_id: string;
  full_name_en: string;
  full_name_ar: string | null;
  open_tasks: number;
  overdue: number;
}[];

export type FinanceAnswer = {
  from: string;
  to: string;
  revenue: number;
  cost: number;
  profit: number;
  /** The rows whose cost is not known yet: they are in the revenue, not in the cost or the profit. */
  provisional: { units: number };
};

type Tile = { value: number | null; measured: boolean; last_year: number | null; last_year_measured: boolean };
export type FiguresAnswer = {
  period: { from: string; to: string };
  tiles: {
    clients: { sign_ups: Tile; onboarded: Tile };
    tenders_submitted: Tile;
    awarded_value: Tile;
    partnerships_signed: Tile;
    government_contracts: Tile;
  };
};

export type AchievementsAnswer = {
  total: number;
  /** Whose achievements the total counts (V734). */
  whose?: Whose | null;
  rows: { id: string; title: string; happened_on: string | null; category_en: string; category_ar: string }[];
};

/** What a block read, by its kind; null when its read failed (the block says so and the rest of the page stands). */
export type BlockData =
  | { kind: 'today'; data: TodayAnswer }
  | { kind: 'waits'; data: WaitsAnswer }
  | { kind: 'kpi_pace'; data: KpiQuarterAnswer }
  | { kind: 'my_kpis'; data: MyKpisAnswer }
  | { kind: 'board'; data: FunnelAnswer }
  | { kind: 'my_pipeline'; data: MyPipelineAnswer }
  | { kind: 'projects'; data: ProjectsAnswer }
  | { kind: 'team_load'; data: LoadAnswer }
  | { kind: 'achievements'; data: AchievementsAnswer }
  | { kind: 'finance'; data: FinanceAnswer }
  | { kind: 'figures'; data: FiguresAnswer }
  | { kind: 'reports'; data: ReportsBlockAnswer };

const BOARD = 'board:';
/** The Pipeline board a block shows, or null for any other block. */
export const boardOf = (kind: string) => (kind.startsWith(BOARD) ? kind.slice(BOARD.length) : null);

/** The blocks that are a list, so "how many rows" means something for them. */
const LISTS = [
  'today',
  'waits',
  'kpi_pace',
  'my_kpis',
  'team_load',
  'my_pipeline',
  'projects',
  'achievements',
  'reports',
];
export const hasRows = (kind: string) => LISTS.includes(kind);
export const MAX_ROWS = 20;

// ---------------------------------------------------------------- the two calendars

/** Department KPIs run January to December, in quarters. `day` is a Riyadh day, `YYYY-MM-DD`. */
export function quarterOf(day: string): { year: number; quarter: number } {
  return { year: Number(day.slice(0, 4)), quarter: Math.ceil(Number(day.slice(5, 7)) / 3) };
}

/**
 * The year the appraisal year of this day starts in: `start` is that year's first day, as the database answers it for
 * today (the setting's `appraisal_start`, V743). Without it the year runs 1 April to 31 March, as it starts out.
 */
export function appraisalYearOf(day: string, start: string | null = null): number {
  if (start) return Number(start.slice(0, 4));
  const year = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 4 ? year : year - 1;
}

/** `2026` → `2026-27`; a year that starts in January is one calendar year, and says so: `2027`. */
export function appraisalLabel(startYear: number, start: string | null = null): string {
  if (start?.slice(5, 7) === '01') return String(startYear);
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- the address

export type Asked = { view: View; year: number; quarter: number; appraisal: number };
type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);
const yearIn = (v: string | undefined) => (v && /^20\d{2}$/.test(v) ? Number(v) : undefined);

/** What the address asks for; anything it does not say, or says wrongly, is today's. */
export function askedOf(q: Query, canTeam: boolean, today: string, appraisalStart: string | null = null): Asked {
  const now = quarterOf(today);
  const quarter = one(q.q);
  return {
    view: canTeam && one(q.view) !== 'me' ? 'team' : 'me',
    year: yearIn(one(q.year)) ?? now.year,
    quarter: quarter && /^[1-4]$/.test(quarter) ? Number(quarter) : now.quarter,
    appraisal: yearIn(one(q.appraisal)) ?? appraisalYearOf(today, appraisalStart),
  };
}

export function hrefOf(a: Asked): string {
  const q = new URLSearchParams({
    view: a.view,
    year: String(a.year),
    q: String(a.quarter),
    appraisal: String(a.appraisal),
  });
  return `/overview?${q}`;
}

// ---------------------------------------------------------------- the arrangement

/** Shown first, hidden after, each in its order: how the Arrange screen lists them and how they are saved. */
export function inOrder(blocks: Block[]): Block[] {
  return [...blocks.filter((b) => b.shown), ...blocks.filter((b) => !b.shown)];
}

/** One step up or down among the blocks on its own side (shown or hidden); at the end it stays. */
export function moveBlock(blocks: Block[], kind: string, by: 1 | -1): Block[] {
  const list = inOrder(blocks);
  const from = list.findIndex((b) => b.kind === kind);
  const other = list[from + by];
  if (from < 0 || !other || other.shown !== list[from]!.shown) return list;
  list[from + by] = list[from]!;
  list[from] = other;
  return list;
}

/** Dragged onto another block: it takes that block's place, and its side. */
export function dropBlock(blocks: Block[], kind: string, onto: string): Block[] {
  const list = inOrder(blocks);
  const from = list.findIndex((b) => b.kind === kind);
  const to = list.findIndex((b) => b.kind === onto);
  if (from < 0 || to < 0 || from === to) return list;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, { ...moved!, shown: blocks.find((b) => b.kind === onto)!.shown });
  return list;
}

export function changeBlock(blocks: Block[], kind: string, change: Partial<Block>): Block[] {
  return inOrder(blocks.map((b) => (b.kind === kind ? { ...b, ...change } : b)));
}
