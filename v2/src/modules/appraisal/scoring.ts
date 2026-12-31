/**
 * The appraisal's scoring screens (Landing 62c; V668, V667): what `api.appraisal_home` and `api.appraisal_get` answer,
 * and the plain arithmetic the screens need — the tree in reading order, the form's changed values, the HR file.
 * The database decides every score and every permission; nothing here scores.
 */
import { riyadhDay } from '@/core/notify/shown';

export const STEPS = ['draft', 'self', 'manager_review', 'calibration', 'acknowledged', 'locked'] as const;
export type Step = (typeof STEPS)[number];
/** One step of a cycle as it stands: an admin may rename it, date it, and hide Draft or Acknowledged (V891). */
export type CycleStep = { step: Step; title_en: string; title_ar: string; due_on: string | null; hidden: boolean };
export type Reader = 'admin' | 'evaluator' | 'person';

export type Cycle = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  status: 'open' | 'locked';
  pass_mark: number;
  /** Absent until the database that serves them is up to date: the steps then read as they start (`startSteps`). */
  steps?: CycleStep[];
  /** The cycle's top sections with their weights, in order. */
  sections: { code: string; title_en: string; title_ar: string; weight: number }[];
};

export type ListRow = {
  id: string;
  cycle_id: string;
  person_id: string;
  evaluator_id: string;
  step: Step;
  reader: Reader;
  mine: boolean;
  person_en: string;
  person_ar: string | null;
  evaluator_en: string;
  evaluator_ar: string | null;
  self_pct: number | null;
  self_missing: number | null;
  manager_pct: number | null;
  manager_missing: number | null;
  grade: string | null;
  final_pct_locked: number | null;
  grade_locked: string | null;
  locked_at: string | null;
};

/** A person with no appraisal yet in an open cycle. Without a manager they cannot be started, and the screen says so. */
export type Startable = {
  cycle_id: string;
  person_id: string;
  person_en: string;
  person_ar: string | null;
  has_manager: boolean;
};

export type Home = {
  me: string;
  admin: boolean;
  me_has_manager: boolean;
  cycles: Cycle[];
  appraisals: ListRow[];
  startable: Startable[];
};

export type ScoredNode = {
  id: string;
  parent_id: string | null;
  kind: 'section' | 'group' | 'item';
  code: string;
  title_en: string;
  title_ar: string;
  weight: number;
  actual: number | null;
  target: number | null;
  pct: number | null;
};

export type Column = { nodes: ScoredNode[]; final_pct: number | null; grade: string | null; missing: number };

export type ItemMeta = {
  scoring: 'ratio' | 'points' | 'rating' | 'pass_fail';
  unit: string | null;
  definition: string | null;
  source: 'manual' | 'corporate';
  direction: 'higher' | 'lower';
  rating_max: number | null;
  cap_pct: number;
};

export type Band = { label: string; from_pct: number; to_pct: number };

export type Can = {
  self: boolean;
  manager: boolean;
  target: boolean;
  next: 'self' | 'manager_review' | 'calibration' | null;
  send_back: boolean;
  acknowledge: boolean;
  lock: boolean;
};

export type Appraisal = {
  id: string;
  cycle_id: string;
  person_id: string;
  evaluator_id: string;
  step: Step;
  reader: Reader;
  mine: boolean;
  version: number;
  cycle: { name: string; starts_on: string; ends_on: string; pass_mark: number };
  /** Absent until the database that serves them is up to date: the steps then read as they start (`startSteps`). */
  steps?: CycleStep[];
  person: {
    full_name_en: string;
    full_name_ar: string | null;
    job_title_en: string | null;
    job_title_ar: string | null;
  };
  evaluator: { full_name_en: string; full_name_ar: string | null };
  self_closing_note: string | null;
  lead_closing_note: string | null;
  employee_signed_at: string | null;
  evaluator_signed_at: string | null;
  locked_at: string | null;
  final_pct_locked: number | null;
  grade_locked: string | null;
  self: Column;
  manager: Column | null;
  comments: Record<string, { self: string | null; manager: string | null }>;
  meta: Record<string, ItemMeta>;
  /** By item: the achievement category it is tied to and how many count in it, fixed once locked (V751). */
  evidence?: Record<string, { code: string; name_en: string; name_ar: string; count: number }>;
  bands: Band[];
  can: Can;
};

/** The six steps as they start, in the reader's own words: what a screen draws when the answer names none. */
export const startSteps = (word: (s: Step) => string): CycleStep[] =>
  STEPS.map((step) => ({ step, title_en: word(step), title_ar: word(step), due_on: null, hidden: false }));

/** The steps a track or a filter draws: every one that is not hidden, and any an appraisal stands on. */
export const shownSteps = (steps: readonly CycleStep[], at: readonly Step[]): CycleStep[] =>
  steps.filter((s) => !s.hidden || at.includes(s.step));

/** A step's name in the reader's language. */
export const stepTitle = (steps: readonly CycleStep[], step: Step, locale: 'en' | 'ar'): string => {
  const s = steps.find((x) => x.step === step);
  return s ? (locale === 'ar' ? s.title_ar : s.title_en) : step;
};

export type TreeRow = { node: ScoredNode; depth: number };

/**
 * The template's tree in reading order: each section, then its groups and items, in the order the database sent them
 * (by sort, then code). A node whose parent is not in the list is drawn at the top rather than lost.
 */
export function treeOf(nodes: readonly ScoredNode[]): TreeRow[] {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, ScoredNode[]>();
  const top: ScoredNode[] = [];
  for (const n of nodes) {
    if (n.parent_id && ids.has(n.parent_id)) {
      const list = kids.get(n.parent_id) ?? [];
      list.push(n);
      kids.set(n.parent_id, list);
    } else top.push(n);
  }
  const out: TreeRow[] = [];
  const walk = (n: ScoredNode, depth: number) => {
    out.push({ node: n, depth });
    for (const c of kids.get(n.id) ?? []) walk(c, depth + 1);
  };
  for (const n of top) walk(n, 0);
  return out;
}

/**
 * Each node's share of the whole appraisal, in points out of 100: a node's weight over its siblings' weights, times its
 * parent's share — the same roll-up the database scores by, so "22.5 of 25" on the page is the item's part of the final
 * %. Display arithmetic only: the % itself always comes from the database.
 */
export function sharesOf(nodes: readonly ScoredNode[]): Map<string, number> {
  const ids = new Set(nodes.map((n) => n.id));
  const parentOf = (n: ScoredNode) => (n.parent_id && ids.has(n.parent_id) ? n.parent_id : null);
  const sums = new Map<string | null, number>();
  for (const n of nodes) sums.set(parentOf(n), (sums.get(parentOf(n)) ?? 0) + n.weight);
  const out = new Map<string, number>();
  for (const { node } of treeOf(nodes)) {
    const parent = parentOf(node);
    const sum = sums.get(parent) ?? 0;
    const base = parent === null ? 100 : (out.get(parent) ?? 0);
    out.set(node.id, sum > 0 ? (base * node.weight) / sum : 0);
  }
  return out;
}

/** The points a % earns of a share ("22.5 of 25"), to two places; nothing when there is no % yet. */
export const pointsOf = (pct: number | null, share: number): number | null =>
  pct === null ? null : Math.round(pct * share) / 100;

/** How many appraisals sit at each step, for the list's filter. */
export function stepCounts(rows: readonly { step: Step }[]): Record<Step, number> {
  const out = { draft: 0, self: 0, manager_review: 0, calibration: 0, acknowledged: 0, locked: 0 };
  for (const r of rows) out[r.step] += 1;
  return out;
}

/** One item's typed values: empty text means "not typed", never zero. */
export type Draft = {
  self_value?: string;
  self_comment?: string;
  manager_value?: string;
  manager_comment?: string;
  target?: string;
};
export type DraftKey = keyof Draft;

/** At most two decimals: "1.250" may be meant as 1250, so it is refused (V841). */
const NUMBER = /^-?\d+(\.\d{1,2})?$/;
const VALUE_KEYS: readonly DraftKey[] = ['self_value', 'manager_value', 'target'];

/** A typed number is digits with an optional decimal part; anything else is refused before it is sent. */
export const isNumber = (s: string) => NUMBER.test(s.trim());

/**
 * What one item's draft sends to `api.appraisal_score_set`: only the keys the person changed. A cleared value is sent
 * as null (the score is taken back); a cleared target is not sent — a person's own target is a number or absent.
 * Answers `null` when a typed value is not a number.
 */
export function valuesOf(draft: Draft): Record<string, number | string | null> | null {
  const out: Record<string, number | string | null> = {};
  for (const key of Object.keys(draft) as DraftKey[]) {
    const raw = draft[key];
    if (raw === undefined) continue;
    const text = raw.trim();
    if (VALUE_KEYS.includes(key)) {
      if (text === '') {
        if (key !== 'target') out[key] = null;
        continue;
      }
      if (!isNumber(text)) return null;
      out[key] = Number(text);
    } else out[key] = text === '' ? null : text;
  }
  return out;
}

/**
 * A column's score as a list shows it: a figure only once every item has a value — a part-filled column is not yet a
 * score, and its grade is not yet a grade.
 */
export function settled(r: ListRow): { self: number | null; manager: number | null; grade: string | null } {
  const self = r.self_missing === 0 ? r.self_pct : null;
  const manager = r.final_pct_locked ?? (r.manager_missing === 0 ? r.manager_pct : null);
  return { self, manager, grade: r.grade_locked ?? (r.manager_missing === 0 ? r.grade : null) };
}

/** The gap the calibration table shows: the manager's score less the person's own; absent when either is. */
export const gapOf = (r: { self: number | null; manager: number | null }) =>
  r.self === null || r.manager === null ? null : Math.round((r.manager - r.self) * 100) / 100;

/** How many appraisals carry each grade, in the order the grades first appear. */
export function gradeCounts(rows: readonly ListRow[]): { grade: string; count: number }[] {
  const out: { grade: string; count: number }[] = [];
  for (const r of rows) {
    const g = settled(r).grade;
    if (!g) continue;
    const hit = out.find((x) => x.grade === g);
    if (hit) hit.count += 1;
    else out.push({ grade: g, count: 1 });
  }
  return out;
}

export type HrRow = {
  /** The person's number in Direct HR (V750): what HR matches the row by. */
  hr_number: string | null;
  name_en: string;
  name_ar: string | null;
  cycle: string;
  sections: { code: string; title_en: string; pct: number | null }[];
  final_pct: number | null;
  grade: string | null;
  locked_at: string | null;
  evidence: string;
};

/** A cell of the HR file: quoted when it holds a comma, a quote or a line break; a formula-looking start is defused. */
export function csvCell(v: string | number | null): string {
  if (v === null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The HR file (V515): one row for each locked appraisal — the HR number (V750), the name, the cycle, each section's score (one column for
 * each section any row has, in first-seen order), the final %, the grade, the day it was locked in Riyadh, and the evidence.
 */
export function hrCsv(
  rows: readonly HrRow[],
  head: {
    number: string;
    name: string;
    nameAr: string;
    cycle: string;
    final: string;
    grade: string;
    locked: string;
    evidence: string;
  },
): string {
  const sections: { code: string; title: string }[] = [];
  for (const r of rows)
    for (const s of r.sections)
      if (!sections.some((x) => x.code === s.code)) sections.push({ code: s.code, title: s.title_en });
  const lines: (string | number | null)[][] = [
    [
      head.number,
      head.name,
      head.nameAr,
      head.cycle,
      ...sections.map((s) => `${s.title} %`),
      head.final,
      head.grade,
      head.locked,
      head.evidence,
    ],
  ];
  for (const r of rows)
    lines.push([
      r.hr_number,
      r.name_en,
      r.name_ar,
      r.cycle,
      ...sections.map((s) => r.sections.find((x) => x.code === s.code)?.pct ?? null),
      r.final_pct,
      r.grade,
      r.locked_at ? riyadhDay(new Date(r.locked_at)) : null,
      r.evidence,
    ]);
  return lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
}

export const APPRAISAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One line of api.appraisal_list: an appraisal the reader may open. The days and the step's name came with V900. */
export type AppraisalListed = {
  id: string;
  person_id: string;
  cycle: string;
  starts_on?: string;
  ends_on?: string;
  step: Step;
  step_name?: { title_en: string; title_ar: string } | null;
  final_pct_locked: number | null;
  grade_locked: string | null;
};
