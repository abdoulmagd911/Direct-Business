import { rpc } from '@/core/db/rpc';
import { readToEnd, sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { readSheetNames } from '@/modules/partners/export-names';
import type { ListEntry } from '@/modules/partners/types';
import type { ProjectsAnswer } from '@/modules/projects/types';
import { keepRow, listFilter, sortRows, type TaskFilters } from './rules';
import type { TaskList, TaskRow } from './types';

const readTasks = (filter: Record<string, unknown>) =>
  readToEnd(
    (p_limit, p_offset) =>
      rpc('tasks', { p_filter: filter as never, p_limit, p_offset }, { retry: true }) as unknown as Promise<TaskList>,
    200,
    (r) => r.id,
  );

/** The Tasks list as a file (V800): this view's tasks, or every task the reader may open — past work too. */
export async function tasksSheet(
  w: SheetWords,
  everything: boolean,
  view: { filters: TaskFilters; me: string; today: string; priorities: ListEntry[]; seesProjects: boolean },
): Promise<Sheet> {
  const rows = everything
    ? (await Promise.all([readTasks({ scope: 'all' }), readTasks({ scope: 'all', past_work: true })])).flat()
    : sortRows(
        (await readTasks(listFilter(view.filters))).filter((r) => keepRow(r, view.filters, view.me, view.today)),
        view.filters.sort,
        view.priorities,
      );
  const [n, projects] = await Promise.all([
    readSheetNames(
      w,
      rows.map((r) => r.partner_id),
    ),
    view.seesProjects && rows.some((r) => r.project_id)
      ? (rpc('projects_screen', {} as never, { retry: true }) as unknown as Promise<ProjectsAnswer>)
      : null,
  ]);
  const projectNames = new Map((projects?.projects ?? []).map((p) => [p.id, p.name]));
  const { head, yes, date, pick } = w;
  const columns: Column<TaskRow>[] = [
    [head('number'), (r) => r.number],
    [head('title'), (r) => r.title],
    [head('status'), (r) => pick(r.status_en, r.status_ar)],
    [head('blocked'), (r) => r.blocked_reason],
    [head('blockedOn'), (r) => date(r.blocked_on)],
    [head('priority'), (r) => pick(r.priority_en, r.priority_ar)],
    [head('type'), (r) => pick(r.type_en, r.type_ar)],
    [head('workType'), (r) => w.t(`pages.projects.types.${r.work_type}`)],
    [head('partner'), (r) => n.partner(r.partner_id)],
    [head('project'), (r) => (r.project_id ? (projectNames.get(r.project_id) ?? w.t('export.hidden')) : '')],
    [head('responsible'), (r) => n.person(r.owner_id)],
    [head('deputy'), (r) => n.person(r.deputy_id)],
    [head('helpers'), (r) => r.helpers.map(n.person).join(', ')],
    [head('team'), (r) => n.team(r.team_id)],
    [head('start'), (r) => date(r.start_on)],
    [head('due'), (r) => date(r.due_on)],
    [head('overdue'), (r) => yes(r.overdue)],
    [head('happenedOn'), (r) => date(r.happened_on)],
    [head('loggedAt'), (r) => date(r.logged_at)],
    [head('closedAt'), (r) => date(r.closed_at)],
    [head('cancelledReason'), (r) => r.cancelled_reason],
    [head('stepsDone'), (r) => (r.action_items_total ?? 0) - r.open_action_items],
    [head('stepsTotal'), (r) => r.action_items_total ?? 0],
    [head('starred'), (r) => yes(r.starred)],
    [head('needsHelp'), (r) => yes(r.escalated)],
    [head('needsHelpAt'), (r) => date(r.escalated_at)],
    [head('needsHelpBy'), (r) => n.person(r.escalated_by)],
    [head('needsHelpFrom'), (r) => n.person(r.escalated_to)],
    [head('needsHelpNote'), (r) => r.escalated_note],
    [head('achievement'), (r) => r.achievement_number],
    [head('pastWork'), (r) => yes(r.past_work)],
    [head('loggedLate'), (r) => yes(r.logged_late)],
    [head('stale'), (r) => yes(r.stale)],
    [head('lastActivity'), (r) => date(r.last_activity_on)],
  ];
  return sheetOf(columns, rows);
}
