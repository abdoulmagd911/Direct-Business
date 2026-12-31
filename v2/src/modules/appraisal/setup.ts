/**
 * The appraisal's set-up (Landing 62d; V669): what `api.appraisal_setup` answers, and the plain arithmetic the set-up
 * screen needs — the tree in reading order, where a node may sit, what a form sends, whether a list of bands holds
 * together, the dates a new cycle starts from. Every rule that decides anything is the database's (APR-04); this file
 * only orders and checks what a person typed before it is sent.
 */
import type { CycleStep, Step } from './scoring';

export type Kind = 'section' | 'group' | 'item';
export type Scoring = 'ratio' | 'points' | 'rating' | 'pass_fail';

export type SetupNode = {
  id: string;
  parent_id: string | null;
  kind: Kind;
  code: string;
  title_en: string;
  title_ar: string;
  weight: number;
  sort: number;
  definition: string | null;
  unit: string | null;
  target: number | null;
  direction: 'higher' | 'lower';
  source: 'manual' | 'corporate';
  scoring: Scoring;
  points_table: string | null;
  rating_max: number | null;
  cap_pct: number;
  hidden: boolean;
  /** An item tied to an achievement category (V751), by the category's code. */
  category?: string | null;
  /** A cycle's item only: the corporate figure entered for everyone, when its source is corporate. */
  actual?: number | null;
};

export type Band = { label: string; from_pct: number; to_pct: number };
export type PointsBand = { from_pct: number; points: number };
export type PointsTable = {
  id: string;
  key: string;
  name_en: string;
  name_ar: string;
  full_marks: number;
  bands: PointsBand[];
  used: number;
  /** A locked appraisal was scored by it, so it does not change any more (V753). */
  locked?: boolean;
};
export type SetupTemplate = { id: string; name: string; notes: string | null; cycles: number; nodes: SetupNode[] };
export type SetupCycle = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  status: 'open' | 'locked';
  pass_mark: number;
  template_id: string;
  template_name: string | null;
  appraisals: number;
  locked: number;
  /** The cycle's six steps, hidden ones marked (V891). */
  steps?: CycleStep[];
  nodes: SetupNode[];
};
/** An achievement category an item may be tied to: one for each code, whatever the year's plan (V751). */
export type Category = { code: string; name_en: string; name_ar: string };
export type StartSection = { code: string; title_en: string; title_ar: string; weight: number };
export type Setup = {
  starting: {
    pass_mark: number;
    item_cap_pct: number;
    section_weights: StartSection[];
    grade_bands_start: Band[];
    can_edit: boolean;
  };
  bands_saved: boolean;
  bands: Band[];
  points_tables: PointsTable[];
  categories: Category[];
  templates: SetupTemplate[];
  cycles: SetupCycle[];
  /** The dates a new cycle starts from: the first appraisal year no cycle covers (V743). Boxes the person may change. */
  next_cycle: { name: string; starts_on: string; ends_on: string } | null;
};

/** The steps an admin may hide. The scores are typed and read in the others, and the database refuses to hide them. */
export const HIDEABLE: readonly Step[] = ['draft', 'acknowledged'];
/** The boxes of a step's form that cannot be sent: both names, of 40 characters at most, and a day that is one. */
export function stepProblems(f: { en: string; ar: string; due: string | undefined }): ('en' | 'ar' | 'due')[] {
  const name = (s: string) => s.trim() !== '' && s.trim().length <= 40;
  return [
    ...(name(f.en) ? [] : (['en'] as const)),
    ...(name(f.ar) ? [] : (['ar'] as const)),
    ...(f.due === undefined || /^\d{4}-\d{2}-\d{2}$/.test(f.due) ? [] : (['due'] as const)),
  ];
}

export const SETUP_TABS = ['cycles', 'templates', 'bands', 'points', 'starting'] as const;
export type SetupTab = (typeof SETUP_TABS)[number];

/** One row of the tree as the screen draws it. */
export type TreeRow = {
  node: SetupNode;
  depth: number;
  /** First and last among its siblings: Move up and Move down are shut at the ends. */
  first: boolean;
  last: boolean;
  /** Hidden itself, or under a hidden parent: left out of a cycle either way. */
  out: boolean;
  /** Its share of its siblings' weights, in %, or null when they add up to nothing. */
  share: number | null;
};

/** The nodes in reading order — each parent, then its children by their order — with what each row needs. */
export function rowsOf(nodes: SetupNode[]): TreeRow[] {
  const kids = new Map<string | null, SetupNode[]>();
  for (const n of nodes) {
    const list = kids.get(n.parent_id) ?? [];
    list.push(n);
    kids.set(n.parent_id, list);
  }
  for (const list of kids.values()) list.sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
  const out: TreeRow[] = [];
  const walk = (parent: string | null, depth: number, parentOut: boolean) => {
    const list = kids.get(parent) ?? [];
    const sum = list.reduce((s, n) => s + n.weight, 0);
    list.forEach((node, i) => {
      const gone = parentOut || node.hidden;
      out.push({
        node,
        depth,
        first: i === 0,
        last: i === list.length - 1,
        out: gone,
        share: sum > 0 ? (node.weight / sum) * 100 : null,
      });
      walk(node.id, depth + 1, gone);
    });
  };
  walk(null, 0, false);
  return out;
}

/** What the sections' weights add up to (the hidden ones left out): shown beside the tree so a person sees 100 or not. */
export function sectionTotal(nodes: SetupNode[]): number {
  return nodes.filter((n) => n.kind === 'section' && !n.hidden).reduce((s, n) => s + n.weight, 0);
}

/** The kinds that may be added under a node of this kind (null = the top of the template). */
export function kindsUnder(parent: Kind | null): Kind[] {
  if (parent === null) return ['section'];
  if (parent === 'section') return ['group', 'item'];
  if (parent === 'group') return ['item'];
  return [];
}

/** The nodes a node of this kind may be moved under: a group under a section, an item under a section or a group —
 * never under itself or under something that sits below it. A section stays at the top. */
export function parentsFor(kind: Kind, nodes: SetupNode[], self?: string): SetupNode[] {
  if (kind === 'section') return [];
  const below = new Set<string>();
  if (self) {
    below.add(self);
    let grew = true;
    while (grew) {
      grew = false;
      for (const n of nodes)
        if (n.parent_id && below.has(n.parent_id) && !below.has(n.id)) {
          below.add(n.id);
          grew = true;
        }
    }
  }
  return rowsOf(nodes)
    .map((r) => r.node)
    .filter((n) => !below.has(n.id) && (kind === 'group' ? n.kind === 'section' : n.kind !== 'item'));
}

/** A node's form, every box as the person typed it. */
export type NodeForm = {
  kind: Kind;
  parent: string;
  code: string;
  title_en: string;
  title_ar: string;
  weight: string;
  definition: string;
  unit: string;
  target: string;
  direction: 'higher' | 'lower';
  source: 'manual' | 'corporate';
  scoring: Scoring;
  points_table: string;
  rating_max: string;
  cap_pct: string;
  category: string;
};

export function formOf(n: SetupNode | null, kind: Kind, parentCode: string, cap: number): NodeForm {
  const s = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
  return {
    kind: n?.kind ?? kind,
    parent: parentCode,
    code: n?.code ?? '',
    title_en: n?.title_en ?? '',
    title_ar: n?.title_ar ?? '',
    weight: s(n?.weight ?? null),
    definition: n?.definition ?? '',
    unit: n?.unit ?? '',
    target: s(n?.target),
    direction: n?.direction ?? 'higher',
    source: n?.source ?? 'manual',
    scoring: n?.scoring ?? 'ratio',
    points_table: n?.points_table ?? '',
    rating_max: s(n?.rating_max),
    cap_pct: s(n?.cap_pct ?? cap),
    category: n?.category ?? '',
  };
}

const CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
/** Digits and a point before at most two decimals: "1.250" may be meant as 1250, so it is refused (V841). */
export const isNumber = (s: string) => /^-?\d+(\.\d{1,2})?$/.test(s.trim());
/** A weight keeps three decimals, as the database does. */
const isWeight = (s: string) => /^\d+(\.\d{1,3})?$/.test(s.trim());

/** The boxes of a node's form that cannot be sent as they are, by name. `fixed` = an item of a cycle: its kind, code,
 * place and scoring rule are not asked. */
export function nodeProblems(f: NodeForm, fixed = false): (keyof NodeForm)[] {
  const bad: (keyof NodeForm)[] = [];
  if (!fixed && !CODE.test(f.code.trim())) bad.push('code');
  if (f.title_en.trim() === '') bad.push('title_en');
  if (f.title_ar.trim() === '') bad.push('title_ar');
  if (!isWeight(f.weight)) bad.push('weight');
  if (f.unit.trim().length > 20) bad.push('unit');
  if (f.kind === 'item') {
    if (f.target.trim() !== '' && !isNumber(f.target)) bad.push('target');
    if (!isNumber(f.cap_pct) || Number(f.cap_pct) < 100) bad.push('cap_pct');
    if (!fixed && f.scoring === 'rating' && (!isNumber(f.rating_max) || Number(f.rating_max) <= 0))
      bad.push('rating_max');
    if (!fixed && f.scoring === 'points' && f.points_table === '') bad.push('points_table');
  }
  if (!fixed && f.kind !== 'section' && f.parent === '') bad.push('parent');
  return bad;
}

/** What the door is sent for a node: a template's node (`fixed` false) carries everything; a cycle's only what may
 * still be corrected. A new node also carries its kind and code. */
export function nodeValues(f: NodeForm, isNew: boolean, fixed = false): Record<string, unknown> {
  const item = f.kind === 'item';
  const out: Record<string, unknown> = {
    title_en: f.title_en.trim(),
    title_ar: f.title_ar.trim(),
    weight: Number(f.weight),
    definition: f.definition.trim(),
  };
  if (item) {
    out.unit = f.unit.trim();
    out.target = f.target.trim() === '' ? null : Number(f.target);
    out.direction = f.direction;
    out.cap_pct = Number(f.cap_pct);
    out.category = f.category;
  }
  if (fixed) return out;
  if (isNew) {
    out.kind = f.kind;
    out.code = f.code.trim();
  }
  if (f.kind !== 'section') out.parent = f.parent;
  if (item) {
    out.source = f.source;
    out.scoring = f.scoring;
    out.points_table = f.scoring === 'points' ? f.points_table : '';
    out.rating_max = f.scoring === 'rating' ? Number(f.rating_max) : null;
  }
  return out;
}

/** A band's row as typed. */
export type BandForm = { label: string; from_pct: string; to_pct: string };
export const bandForms = (bands: Band[]): BandForm[] =>
  bands.map((b) => ({ label: b.label, from_pct: String(b.from_pct), to_pct: String(b.to_pct) }));

export type BandProblem = 'empty' | 'label' | 'number' | 'order' | 'overlap' | 'start';

/**
 * Why a list of grade bands cannot be saved, or null when it can: at least one band; each with a name and two numbers,
 * its end not under its start; lowest first with none running into the next; the lowest starting at 0 so every score
 * has a grade.
 */
export function bandsProblem(rows: BandForm[]): { problem: BandProblem; row: number } | null {
  if (rows.length === 0) return { problem: 'empty', row: -1 };
  for (const [i, r] of rows.entries()) {
    if (r.label.trim() === '') return { problem: 'label', row: i };
    if (!isNumber(r.from_pct) || !isNumber(r.to_pct) || Number(r.from_pct) < 0) return { problem: 'number', row: i };
    if (Number(r.to_pct) < Number(r.from_pct)) return { problem: 'order', row: i };
  }
  const sorted = rows
    .map((r, i) => ({ i, from: Number(r.from_pct), to: Number(r.to_pct) }))
    .sort((x, y) => x.from - y.from);
  let before: { i: number; from: number; to: number } | null = null;
  for (const band of sorted) {
    if (before === null && band.from !== 0) return { problem: 'start', row: band.i };
    if (before !== null && band.from <= before.to) return { problem: 'overlap', row: band.i };
    before = band;
  }
  return null;
}

/** The bands as the door takes them, lowest first. */
export const bandsOf = (rows: BandForm[]): Band[] =>
  rows
    .map((r) => ({ label: r.label.trim(), from_pct: Number(r.from_pct), to_pct: Number(r.to_pct) }))
    .sort((a, b) => a.from_pct - b.from_pct);

export type PointsRow = { from_pct: string; points: string };
export type PointsProblem = 'key' | 'name_en' | 'name_ar' | 'full' | 'rows';
/** The boxes of a points table's form that cannot be sent, by name: a key, both names, full marks above 0, and at
 * least one band, every band two numbers. */
export function pointsProblems(
  key: string,
  nameEn: string,
  nameAr: string,
  full: string,
  rows: PointsRow[],
): PointsProblem[] {
  const bad: PointsProblem[] = [];
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(key.trim())) bad.push('key');
  if (nameEn.trim() === '') bad.push('name_en');
  if (nameAr.trim() === '') bad.push('name_ar');
  if (!isNumber(full) || Number(full) <= 0) bad.push('full');
  if (
    rows.length === 0 ||
    rows.some((r) => !isNumber(r.from_pct) || !isNumber(r.points) || Number(r.from_pct) < 0 || Number(r.points) < 0)
  )
    bad.push('rows');
  return bad;
}

/** api.appraisal_setup's answer, or null when what arrived is not one (a read that failed). */
export function setupOf(answer: unknown): Setup | null {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return null;
  const a = answer as Partial<Setup>;
  if (!a.starting || !Array.isArray(a.templates) || !Array.isArray(a.cycles) || !Array.isArray(a.bands)) return null;
  return {
    ...(a as Setup),
    points_tables: Array.isArray(a.points_tables) ? a.points_tables : [],
    categories: Array.isArray(a.categories) ? a.categories : [],
  };
}
