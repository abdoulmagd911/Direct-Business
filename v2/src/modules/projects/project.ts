// The Projects list's filters and order, a project's progress, and what its forms send — apart from any screen (V706–V709).
import { formatNumber } from '@/core/i18n/format';
import { named, typedNumber } from '@/modules/pipeline/board';
import type { FieldKind, Named } from '@/modules/pipeline/types';
import type { RecordFile } from '@/ui/record/FilesSection';
import type { Category, Column, Happening, Layout, Project, ProjectDetail, Status } from './types';

const word = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined);

/** Tasks done of its tasks, in whole percent; a project with no task yet stands at 0. */
export const progressOf = (p: Pick<Project, 'tasks_done' | 'tasks_total'>): number =>
  p.tasks_total ? Math.round((p.tasks_done / p.tasks_total) * 100) : 0;

export const isOpen = (p: Pick<Project, 'category'>) => p.category !== 'done' && p.category !== 'cancelled';
/** Past its end date and not closed. */
export const isLate = (p: Pick<Project, 'category' | 'due_on'>, today: string) =>
  isOpen(p) && !!p.due_on && p.due_on < today;

// ------------------------------------------------------------------ the list
export const VIEWS = ['all', 'open', 'active'] as const;
export type View = (typeof VIEWS)[number];
export type Filters = {
  view: View;
  status?: string;
  owner?: string;
  partner?: string;
  type?: Project['work_type'];
  /** A column's key; with a dash before it, from the last to the first. */
  sort?: string;
};

export function readFilters(q: Record<string, unknown>): Filters {
  return {
    view: VIEWS.find((v) => v === q.view) ?? 'all',
    status: word(q.status),
    owner: word(q.owner),
    partner: word(q.partner),
    type: (['client', 'internal'] as const).find((x) => x === q.type),
    sort: word(q.sort),
  };
}

export function listHref(f: Filters): string {
  const q = new URLSearchParams();
  if (f.view !== 'all') q.set('view', f.view);
  for (const k of ['status', 'owner', 'partner', 'type', 'sort'] as const) if (f[k]) q.set(k, f[k]);
  const s = q.toString();
  return s ? `/projects?${s}` : '/projects';
}

const inView = (p: Project, v: View) => (v === 'open' ? isOpen(p) : v === 'active' ? p.category === 'active' : true);
const inFilters = (p: Project, f: Filters) =>
  (!f.status || p.status === f.status) &&
  (!f.owner || p.owner_id === f.owner) &&
  (!f.partner || p.partner_id === f.partner) &&
  (!f.type || p.work_type === f.type);
export function viewCounts(all: Project[], f: Filters): Record<View, number> {
  const rows = all.filter((p) => inFilters(p, f));
  return {
    all: rows.length,
    open: rows.filter((p) => inView(p, 'open')).length,
    active: rows.filter((p) => inView(p, 'active')).length,
  };
}

/** What a column orders by: a number, or words in the language on screen; null stands last either way. */
export type Words = (p: Project, c: Column) => string;
function sortValue(p: Project, c: Column, statuses: Status[], words: Words): string | number | null {
  if (c.built_in) {
    if (c.key === 'number') return p.number;
    if (c.key === 'status') return statuses.findIndex((s) => s.key === p.status);
    if (c.key === 'dates') return p.due_on;
    if (c.key === 'progress') return progressOf(p);
    if (c.key === 'value') return p.value_sar;
  } else if (c.kind === 'number') return p.columns[c.key] ? Number(p.columns[c.key]) : null;
  else if (c.kind === 'date') return p.columns[c.key] ?? null;
  return words(p, c) || null;
}
export function projectsIn(all: Project[], f: Filters, layout: Layout, words: Words, locale: string): Project[] {
  const rows = all.filter((p) => inFilters(p, f) && inView(p, f.view));
  const back = f.sort?.startsWith('-') ?? false;
  const col = f.sort && layout.columns.find((c) => c.key === f.sort!.replace(/^-/, ''));
  if (!col) return rows;
  const keyed = rows.map((p) => ({ p, v: sortValue(p, col, layout.statuses, words) }));
  keyed.sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
    const n =
      typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v), locale);
    return back ? -n : n;
  });
  return keyed.map((x) => x.p);
}
/** Pressing a column's heading: first to last, then last to first, then as it was. */
export const nextSort = (sort: string | undefined, key: string): string | undefined =>
  sort === key ? `-${key}` : sort === `-${key}` ? undefined : key;

// ------------------------------------------------------------------ what happened, its files among it
export function happenings(p: Pick<ProjectDetail, 'activity'>, files: RecordFile[]): Happening[] {
  const added = files.map((f): Happening => {
    const name = f.original_name ?? f.display_name_en;
    return { kind: 'file', at: f.added_at, by: f.added_by, what_en: name, what_ar: name };
  });
  return [...p.activity, ...added].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ------------------------------------------------------------------ a project's own form
/** The form's values: its own by name, an added column's under c:key, an added section's under s:key. */
export type Values = Record<string, string>;
export const added = (layout: Layout) => ({
  columns: layout.columns.filter((c) => !c.built_in),
  sections: layout.sections.filter((s) => !s.built_in),
});
const shownNumber = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === '' ? '' : formatNumber(Number(v), 'en', { maximumFractionDigits: 2 });

export function startValues(p: ProjectDetail | null, layout: Layout, me: string): Values {
  const own = added(layout);
  return {
    name: p?.name ?? '',
    partner_id: p?.partner_id ?? '',
    owner_id: p?.owner_id ?? me,
    // a new project starts where the database would start it: the first status that counts as active, else as planned
    status: p?.status ?? firstStatus(layout.statuses)?.key ?? '',
    start_on: p?.start_on ?? '',
    due_on: p?.due_on ?? '',
    value_sar: shownNumber(p?.value_sar),
    card: p?.card ? `${p.card.entity}:${p.card.id}` : '',
    description: p?.description ?? '',
    ...Object.fromEntries(
      own.columns.map((c) => [
        `c:${c.key}`,
        c.kind === 'number' ? shownNumber(p?.columns[c.key]) : (p?.columns[c.key] ?? ''),
      ]),
    ),
    ...Object.fromEntries(own.sections.map((s) => [`s:${s.key}`, p?.sections[s.key] ?? ''])),
  };
}
export const firstStatus = (all: Status[]) =>
  all.find((s) => s.shown && s.category === 'active') ?? all.find((s) => s.shown && s.category === 'planned');

export type ValueProblem = 'needed' | 'number' | 'dates';
export function valueProblems(v: Values, layout: Layout): Record<string, ValueProblem> {
  const out: Record<string, ValueProblem> = {};
  if (!v.name?.trim()) out.name = 'needed';
  if (typedNumber(v.value_sar ?? '') === undefined) out.value_sar = 'number';
  if (v.start_on && v.due_on && v.due_on < v.start_on) out.due_on = 'dates';
  for (const c of added(layout).columns)
    if (c.kind === 'number' && typedNumber(v[`c:${c.key}`] ?? '') === undefined) out[`c:${c.key}`] = 'number';
  return out;
}

/** What a save sends: what was changed, and nothing else. A project with a partner is client work, one without internal. */
export function projectWrites(was: Values, now: Values, layout: Layout, fresh: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const own: { columns: Record<string, unknown>; sections: Record<string, unknown> } = { columns: {}, sections: {} };
  const numbers = new Set([
    'value_sar',
    ...added(layout)
      .columns.filter((c) => c.kind === 'number')
      .map((c) => `c:${c.key}`),
  ]);
  for (const k of Object.keys(now)) {
    const v = (now[k] ?? '').trim();
    if (v === (fresh ? '' : (was[k] ?? '').trim())) continue;
    const value = v === '' ? null : numbers.has(k) ? typedNumber(v) : v;
    if (k.startsWith('c:')) own.columns[k.slice(2)] = value;
    else if (k.startsWith('s:')) own.sections[k.slice(2)] = value;
    else out[k] = value;
  }
  if (fresh || 'partner_id' in out) out.work_type = now.partner_id ? 'client' : 'internal';
  if (Object.keys(own.columns).length) out.columns = own.columns;
  if (Object.keys(own.sections).length) out.sections = own.sections;
  return out;
}

// ------------------------------------------------------------------ Edit projects
type Row = Named & { ref: string; id?: string; key?: string; version?: number; shown: boolean };
export type StatusRow = Row & { category: Category; projects: number };
export type ColumnRow = Row & {
  kind: FieldKind;
  built_in: boolean;
  options: { key?: string; en: string; ar: string }[];
};
export type SectionRow = Row & { built_in: boolean };
export type LayoutForm = { statuses: StatusRow[]; columns: ColumnRow[]; sections: SectionRow[] };

export function layoutForm(l: Layout): LayoutForm {
  return {
    statuses: l.statuses.map((s) => ({ ...s, ref: s.id })),
    columns: l.columns.map((c) => ({ ...c, ref: c.id, options: c.options.map((o) => ({ ...o })) })),
    sections: l.sections.map((s) => ({ ...s, ref: s.id })),
  };
}

export type LayoutProblem = { part: keyof LayoutForm; why: 'name' | 'options' | 'last_status' | 'name_column' };
const blank = (n: Named) => !n.name_en.trim() && !n.name_ar.trim();
export function layoutProblem(f: LayoutForm): LayoutProblem | null {
  for (const part of ['statuses', 'columns', 'sections'] as const)
    if (f[part].some(blank)) return { part, why: 'name' };
  for (const category of ['active', 'done'] as const)
    if (!f.statuses.some((s) => s.shown && s.category === category)) return { part: 'statuses', why: 'last_status' };
  if (f.columns.some((c) => c.key === 'name' && !c.shown)) return { part: 'columns', why: 'name_column' };
  if (f.columns.some((c) => c.kind === 'list' && !c.built_in && !c.options.some((o) => o.en.trim() || o.ar.trim())))
    return { part: 'columns', why: 'options' };
  return null;
}

/** A name written in one language only stands for both until the other is written. */
const both = (n: Named): Named => ({
  name_en: n.name_en.trim() || n.name_ar.trim(),
  name_ar: n.name_ar.trim() || n.name_en.trim(),
});
export function layoutWrites(f: LayoutForm) {
  const base = (r: Row) => ({ id: r.id, version: r.version, shown: r.shown, ...both(r) });
  return {
    statuses: f.statuses.map((s) => ({ ...base(s), category: s.category })),
    columns: f.columns.map((c) => ({
      ...base(c),
      kind: c.kind,
      ...(c.kind === 'list' && !c.built_in ? { options: c.options } : {}),
    })),
    sections: f.sections.map(base),
  };
}

export { named };
