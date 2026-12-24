import { rpc } from '@/core/db/rpc';
import { readToEnd, sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { readSheetNames } from '@/modules/partners/export-names';
import {
  apiFilter,
  displayLine,
  sortAchievements,
  type AchievementPage,
  type AchievementRow,
  type ListFilter,
} from './types';

/** Achievements as a file (V800): this view's, or every one the reader may open — drafts and past work too. */
export async function achievementsSheet(w: SheetWords, everything: boolean, filter: ListFilter): Promise<Sheet> {
  const asked = everything ? {} : apiFilter(filter);
  const read = await readToEnd(
    (p_limit, p_offset) =>
      rpc(
        'achievements',
        { p_filter: asked as never, p_limit, p_offset },
        { retry: true },
      ) as unknown as Promise<AchievementPage>,
    200,
    (r) => r.id,
  );
  const rows = sortAchievements(read, filter.sort, w.locale);
  const n = await readSheetNames(
    w,
    rows.map((r) => r.partner_id),
  );
  const { head, yes, date, pick } = w;
  const columns: Column<AchievementRow>[] = [
    [head('number'), (r) => r.number],
    [head('achievement'), (r) => displayLine(pick(r.line_en, r.line_ar))],
    [head('title'), (r) => r.title],
    [head('category'), (r) => pick(r.category_en, r.category_ar)],
    [head('date'), (r) => date(r.happened_on)],
    [head('responsible'), (r) => n.person(r.owner_id)],
    [head('participants'), (r) => r.participants.map(n.person).join(', ')],
    [head('partner'), (r) => n.partner(r.partner_id)],
    [head('department'), (r) => n.department(r.department_id)],
    [head('count'), (r) => r.count],
    [head('value'), (r) => (r.deal_value === null ? null : Number(r.deal_value))],
    [head('impact'), (r) => pick(r.impact_en, r.impact_ar)],
    [head('countsForKpi'), (r) => yes(r.counts_for_kpi)],
    [head('kpiReason'), (r) => r.kpi_reason],
    [head('task'), (r) => r.source_task_number],
    [head('repeatOf'), (r) => r.repeat_of_number],
    [head('draft'), (r) => yes(r.draft)],
    [head('noEvidence'), (r) => yes(r.no_evidence)],
    [head('pastWork'), (r) => yes(r.past_work)],
    [head('addedLater'), (r) => yes(r.backfilled)],
    [head('loggedLate'), (r) => yes(r.logged_late)],
    [head('loggedAt'), (r) => date(r.logged_at)],
  ];
  return sheetOf(columns, rows);
}
