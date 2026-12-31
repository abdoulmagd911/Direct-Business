// What the Vision board reads (api.vision_board, Landing 74). Every figure is the database's; the helpers below only
// place what was read on the screen.
import type { Measure, PaceStatus } from '@/modules/perf/pace';
import type { Step } from '@/modules/appraisal/scoring';
import type { BOARD_ROWS } from './module';

export type BoardRow = (typeof BOARD_ROWS)[number];
export type ColumnType = Extract<BoardRow, `column_${string}`>;
export type BlockType = Exclude<BoardRow, ColumnType>;

export type BoardBlock = { type: BlockType; title_en: string; title_ar: string; rows: number };
export type BoardColumn = { type: ColumnType; title_en: string; title_ar: string; blocks: BoardBlock[] };

/** A part the reader may not open on its own page carries this and nothing else. */
export type Refused = { allowed: false };

export type PersonalKpi = {
  id: string;
  title_en: string;
  title_ar: string;
  target: number;
  /** The person's own figure (or the company's, entered once); null until there is one. */
  actual: number | null;
  pct: number | null;
};

export type VisionAppraisal = {
  allowed: true;
  id: string | null;
  step: Step | null;
  /** The name its cycle gave the step (V891); absent while the database is older than the site. */
  step_name?: { title_en: string; title_ar: string } | null;
  cycle: string;
  counted: number;
  not_counted: number;
  kpis: PersonalKpi[];
};

export type VisionPace = {
  allowed: true;
  on_track: number;
  at_risk: number;
  behind: number;
  total: number;
  rows: {
    id: string;
    name_en: string;
    name_ar: string;
    measure: Measure;
    pace: number | null;
    status: PaceStatus;
  }[];
};

export type VisionBoard = {
  /** The first of the month in Riyadh, `YYYY-MM-01`. */
  month: string;
  today: string;
  columns: BoardColumn[];
  /** The reader may change what shows (Full on Settings → Targets). */
  can_edit: boolean;
  /** Each part is null when no shown row asks for it. */
  appraisal: VisionAppraisal | Refused | null;
  tasks: { allowed: true; open: number; due_today: number; done_month: number } | Refused | null;
  achievements:
    | { allowed: true; total: number; rows: { id: string; number: string; title: string; happened_on: string }[] }
    | Refused
    | null;
  plan: { allowed: true; year: number; status: 'draft' | 'active' | 'closed' | null } | Refused | null;
  pace: VisionPace | Refused | null;
  year: {
    allowed: boolean;
    achievements: number | null;
    tasks: { open: number; done_month: number } | null;
  } | null;
  links: { appraisal: boolean; tasks: boolean; kpi_pace: boolean };
};

/** Where a column's one link goes, or null when the reader may not open it (or the column has no subject). */
export function columnLink(b: VisionBoard, type: ColumnType): string | null {
  if (type === 'column_appraisal' && b.links.appraisal)
    return b.appraisal?.allowed && b.appraisal.id ? `/appraisal/${b.appraisal.id}` : '/appraisal';
  if (type === 'column_work' && b.links.tasks) return '/tasks';
  if (type === 'column_department' && b.links.kpi_pace) return '/reports/kpi-pace';
  return null;
}
