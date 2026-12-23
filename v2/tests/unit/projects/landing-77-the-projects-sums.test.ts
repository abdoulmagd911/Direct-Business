/**
 * Landing 77 (V706 to V709) — Projects apart from the screen: progress is tasks done of its tasks; the list's views,
 * filters and order, and its address; what a project's form sends and refuses; what Edit projects sends and refuses;
 * its activity with its files among it. Every value is made up.
 * Sabotage: tests/sabotage/landing-77.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  firstStatus,
  happenings,
  isLate,
  layoutForm,
  layoutProblem,
  layoutWrites,
  listHref,
  nextSort,
  progressOf,
  projectsIn,
  projectWrites,
  readFilters,
  startValues,
  valueProblems,
  viewCounts,
} from '../../../src/modules/projects/project';
import type { Column, Layout, Project, ProjectDetail, Section, Status } from '../../../src/modules/projects/types';
import type { RecordFile } from '../../../src/ui/record/FilesSection';

const TODAY = '2026-12-23';
const status = (key: string, category: Status['category'], over: Partial<Status> = {}): Status => ({
  id: `s-${key}`,
  key,
  name_en: key,
  name_ar: key,
  category,
  shown: true,
  projects: 0,
  version: 1,
  ...over,
});
const column = (key: string, over: Partial<Column> = {}): Column => ({
  id: `c-${key}`,
  key,
  name_en: key,
  name_ar: key,
  kind: 'text',
  built_in: true,
  options: [],
  shown: true,
  version: 1,
  ...over,
});
const section = (key: string, over: Partial<Section> = {}): Section => ({
  id: `p-${key}`,
  key,
  name_en: key,
  name_ar: key,
  built_in: true,
  shown: true,
  version: 1,
  ...over,
});
const layout: Layout = {
  statuses: [
    status('planned', 'planned'),
    status('active', 'active'),
    status('on_hold', 'on_hold'),
    status('done', 'done'),
  ],
  columns: [
    column('number'),
    column('name'),
    column('status'),
    column('dates'),
    column('progress'),
    column('budget', { built_in: false, kind: 'number' }),
  ],
  sections: [section('tasks'), section('risks', { built_in: false })],
};
const project = (id: string, over: Partial<Project> = {}): Project => ({
  id,
  number: `PRJ-2026-${id}`,
  name: `Project ${id}`,
  description: null,
  work_type: 'internal',
  partner_id: null,
  partner_en: null,
  partner_ar: null,
  owner_id: 'me',
  department_id: 'd',
  status: 'active',
  status_en: 'Active',
  status_ar: 'نشط',
  category: 'active',
  start_on: null,
  due_on: null,
  value_sar: null,
  columns: {},
  health: null,
  tasks_done: 0,
  tasks_total: 0,
  may_edit: true,
  version: 1,
  ...over,
});
const detail = (over: Partial<ProjectDetail> = {}): ProjectDetail => ({
  ...project('1'),
  layout,
  can: { add: true, edit_layout: true, assign: true },
  sections: {},
  people: [],
  card: null,
  tasks: [],
  activity: [],
  health_history: [],
  ...over,
});
const words = (p: Project, c: Column) => (c.key === 'name' ? p.name : '');
const ids = (rows: Project[]) => rows.map((p) => p.id);

describe('a project’s progress', () => {
  it('is its tasks done of its tasks, in whole percent', () => {
    expect(progressOf({ tasks_done: 5, tasks_total: 11 })).toBe(45);
    expect(progressOf({ tasks_done: 3, tasks_total: 3 })).toBe(100);
    expect(progressOf({ tasks_done: 0, tasks_total: 0 })).toBe(0);
  });
  it('a finished project is never late', () => {
    expect(isLate({ category: 'active', due_on: '2026-12-22' }, TODAY)).toBe(true);
    expect(isLate({ category: 'active', due_on: TODAY }, TODAY)).toBe(false);
    expect(isLate({ category: 'done', due_on: '2026-12-01' }, TODAY)).toBe(false);
  });
});

describe('the list', () => {
  const all = [
    project('1', { status: 'on_hold', category: 'on_hold', due_on: '2027-03-01', tasks_done: 1, tasks_total: 2 }),
    project('2', { due_on: null, partner_id: 'org', work_type: 'client', columns: { budget: '900' } }),
    project('3', { status: 'done', category: 'done', due_on: '2026-10-01', columns: { budget: '10000' } }),
  ];
  const show = (q: Record<string, unknown>) => ids(projectsIn(all, readFilters(q), layout, words, 'en'));
  it('Open leaves out finished work, Active leaves out what waits too; the counts follow the filters', () => {
    expect(show({})).toEqual(['1', '2', '3']);
    expect(show({ view: 'open' })).toEqual(['1', '2']);
    expect(show({ view: 'active' })).toEqual(['2']);
    expect(viewCounts(all, readFilters({ type: 'internal' }))).toEqual({ all: 2, open: 1, active: 0 });
    expect(show({ partner: 'org', type: 'client' })).toEqual(['2']);
  });
  it('orders a date, a number and a status by what they are; what is empty stands last both ways', () => {
    expect(show({ sort: 'dates' })).toEqual(['3', '1', '2']);
    expect(show({ sort: '-dates' })).toEqual(['1', '3', '2']);
    expect(show({ sort: 'budget' }), '900 comes before 10,000').toEqual(['2', '3', '1']);
    expect(show({ sort: 'status' }), 'in the order the statuses stand').toEqual(['2', '1', '3']);
    expect(show({ sort: 'gone' }), 'a column that was removed orders nothing').toEqual(['1', '2', '3']);
  });
  it('a heading orders, turns the order round, and lets it go', () => {
    expect([nextSort(undefined, 'name'), nextSort('name', 'name'), nextSort('-name', 'name')]).toEqual([
      'name',
      '-name',
      undefined,
    ]);
  });
  it('the address says what is chosen and reads back the same', () => {
    expect(listHref(readFilters({}))).toBe('/projects');
    const f = readFilters({ view: 'open', status: 'active', type: 'client', sort: '-dates' });
    expect(readFilters(Object.fromEntries(new URL(listHref(f), 'https://x.test').searchParams))).toEqual(f);
    expect(readFilters({ view: 'nonsense', type: 'nonsense' })).toMatchObject({ view: 'all', type: undefined });
  });
});

describe('a project’s form', () => {
  it('a new one starts at the first status for work under way, with the person as its responsible', () => {
    expect(startValues(null, layout, 'me')).toMatchObject({ status: 'active', owner_id: 'me', name: '' });
    expect(firstStatus([status('a', 'planned'), status('b', 'active', { shown: false })])?.key).toBe('a');
  });
  it('sends only what was changed, an added column and an added section under their own names', () => {
    const was = startValues(detail({ columns: { budget: '1200' } }), layout, 'me');
    expect(projectWrites(was, was, layout, false)).toEqual({});
    expect(
      projectWrites(was, { ...was, name: ' New ', 'c:budget': '1,500', 's:risks': 'Late' }, layout, false),
    ).toEqual({ name: 'New', columns: { budget: 1500 }, sections: { risks: 'Late' } });
    expect(projectWrites(was, { ...was, 'c:budget': '' }, layout, false)).toEqual({ columns: { budget: null } });
  });
  it('a project with a partner is client work, one without is internal', () => {
    const was = startValues(null, layout, 'me');
    expect(projectWrites(was, { ...was, name: 'A' }, layout, true)).toMatchObject({ work_type: 'internal' });
    expect(projectWrites(was, { ...was, name: 'A', partner_id: 'org' }, layout, true)).toMatchObject({
      work_type: 'client',
      partner_id: 'org',
    });
  });
  it('asks for a name, numbers that are numbers and an end after the start', () => {
    const was = startValues(null, layout, 'me');
    expect(
      valueProblems({ ...was, start_on: '2026-12-02', due_on: '2026-12-01', value_sar: 'x', 'c:budget': '-1' }, layout),
    ).toEqual({ name: 'needed', due_on: 'dates', value_sar: 'number', 'c:budget': 'number' });
  });
});

describe('Edit projects', () => {
  it('sends every list whole and in order; a new status says what it counts as', () => {
    const f = layoutForm(layout);
    f.statuses.push({
      ref: 'new-1',
      name_en: 'Rolling out',
      name_ar: '',
      shown: true,
      category: 'active',
      projects: 0,
    });
    const w = layoutWrites(f);
    expect(w.statuses.map((s) => s.id)).toEqual(['s-planned', 's-active', 's-on_hold', 's-done', undefined]);
    expect(w.statuses.at(-1)).toMatchObject({ category: 'active', name_ar: 'Rolling out' });
    expect(w.columns).toHaveLength(6);
    expect(w.sections.map((s) => s.id)).toEqual(['p-tasks', 'p-risks']);
  });
  it('refuses a blank name, a list without choices, no status for work under way, and a list without names', () => {
    const f = layoutForm(layout);
    expect(layoutProblem(f)).toBeNull();
    expect(layoutProblem({ ...f, sections: [{ ...f.sections[0]!, name_en: ' ', name_ar: '' }] })).toEqual({
      part: 'sections',
      why: 'name',
    });
    expect(
      layoutProblem({ ...f, columns: [...f.columns, { ...f.columns[5]!, ref: 'n', kind: 'list', options: [] }] }),
    ).toEqual({ part: 'columns', why: 'options' });
    expect(
      layoutProblem({ ...f, statuses: f.statuses.map((s) => (s.key === 'active' ? { ...s, shown: false } : s)) }),
    ).toEqual({ part: 'statuses', why: 'last_status' });
    expect(
      layoutProblem({ ...f, columns: f.columns.map((c) => (c.key === 'name' ? { ...c, shown: false } : c)) }),
    ).toEqual({ part: 'columns', why: 'name_column' });
  });
});

describe('what happened on a project', () => {
  it('has its files among it, newest first', () => {
    const at = (kind: 'created' | 'status', when: string) => ({
      kind,
      at: when,
      by: 'me',
      what_en: null,
      what_ar: null,
    });
    const file = { added_at: '2026-12-10T08:00:00+00:00', added_by: 'you', original_name: 'plan.pdf' } as RecordFile;
    const all = happenings(
      { activity: [at('status', '2026-12-12T08:00:00Z'), at('created', '2026-12-01T08:00:00Z')] },
      [file],
    );
    expect(all.map((x) => x.kind)).toEqual(['status', 'file', 'created']);
    expect(all[1]).toMatchObject({ what_en: 'plan.pdf', by: 'you' });
  });
});
