import { sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { named } from '@/modules/pipeline/board';
import { readSheetNames } from '@/modules/partners/export-names';
import { progressOf } from './project';
import type { Layout, Project } from './types';

/** Projects as a file (V800): the rows given, with every column of the page — the hidden ones too — and what the page says of each. */
export async function projectsSheet(w: SheetWords, rows: Project[], layout: Layout): Promise<Sheet> {
  const n = await readSheetNames(w);
  const { head, date, locale } = w;
  const columns: Column<Project>[] = [
    [head('number'), (p) => p.number],
    [head('name'), (p) => p.name],
    [head('description'), (p) => p.description],
    [head('status'), (p) => w.pick(p.status_en, p.status_ar)],
    [head('workType'), (p) => w.t(`pages.projects.types.${p.work_type}`)],
    [head('partner'), (p) => w.pick(p.partner_en, p.partner_ar)],
    [head('responsible'), (p) => n.person(p.owner_id)],
    [head('department'), (p) => n.department(p.department_id)],
    [head('start'), (p) => date(p.start_on)],
    [head('due'), (p) => date(p.due_on)],
    [head('value'), (p) => (p.value_sar === null ? null : Number(p.value_sar))],
    [head('tasksDone'), (p) => p.tasks_done],
    [head('tasksTotal'), (p) => p.tasks_total],
    [head('progress'), (p) => progressOf(p)],
    [head('health'), (p) => (p.health ? w.t(`pages.projects.health.${p.health.health}`) : '')],
    [head('update'), (p) => p.health?.line],
    [head('updateOn'), (p) => date(p.health?.happened_on)],
    ...layout.columns
      .filter((c) => !c.built_in)
      .map((c): Column<Project> => [
        named(c, locale),
        (p) => {
          const v = p.columns[c.key];
          if (!v) return '';
          if (c.kind === 'person') return n.person(v);
          if (c.kind === 'date') return date(v);
          if (c.kind === 'number') return Number(v);
          const o = c.kind === 'list' ? c.options.find((x) => x.key === v) : undefined;
          return o ? w.pick(o.en, o.ar) : v;
        },
      ]),
  ];
  return sheetOf(columns, rows);
}
