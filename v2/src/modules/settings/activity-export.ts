import { rpc } from '@/core/db/rpc';
import { sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { fieldLabel, listSeparator, shownFields } from '@/ui/record/diff-words';
import { loggedRows, type HistoryRow } from '@/ui/record/history';

/** What the log is asked: its filters, as the page's own read sends them. */
export type LogAsked = { p_actor?: string; p_entities?: string[]; p_since?: string; p_q?: string };
const PAGE = 500;

/** The whole log under these filters, newest first: page after page back from the oldest request read. */
export async function readLog(asked: LogAsked): Promise<HistoryRow[]> {
  const found = new Map<string, HistoryRow>();
  for (let last: HistoryRow | undefined; ;) {
    const page = loggedRows(
      await rpc(
        'activity',
        { ...asked, p_limit: PAGE, ...(last ? { p_before: last.at, p_before_id: last.request_id } : {}) },
        { retry: true },
      ),
    );
    const before = found.size;
    for (const r of page) found.set(r.request_id, r);
    if (page.length < PAGE || found.size === before) return [...found.values()];
    last = page.at(-1);
  }
}

/** The change log as a file (V800): one row for each change, with what stood before and after in words. */
export function activitySheet(
  w: SheetWords,
  rows: HistoryRow[],
  say: {
    /** Nothing for an account that is no person of the team: the row then says how it was done (System, Import). */
    person: (id: string) => string | undefined;
    entity: (key: string) => string;
    value: (row: HistoryRow, field: string, value: unknown) => string;
  },
): Sheet {
  const { head, yes, date, t, locale } = w;
  type Change = HistoryRow['changes'][number];
  type Row = { r: HistoryRow; c: Change };
  // a record's own id is no field anyone changed
  const fieldsOf = (c: Change) => shownFields(c.fields).filter((f) => f !== 'id');
  const values = (row: Row, side: 'before' | 'after') => {
    const held = row.c[side];
    if (!held || typeof held !== 'object') return '';
    const of = held as Record<string, unknown>;
    return fieldsOf(row.c)
      .filter((f) => f in of)
      .map((f) => `${fieldLabel(t, f)}: ${say.value(row.r, f, of[f])}`)
      .join('\n');
  };
  const columns: Column<Row>[] = [
    [head('date'), ({ r }) => date(r.at)],
    [head('who'), ({ r }) => (r.actor_id && say.person(r.actor_id)) || t(`activity.kinds.${r.kind}`)],
    [head('how'), ({ r }) => t(`activity.kinds.${r.kind}`)],
    [head('recordType'), ({ c }) => say.entity(c.entity ?? '')],
    [head('change'), ({ c }) => t(`export.change.${c.action}`)],
    [
      head('fields'),
      ({ c }) =>
        fieldsOf(c)
          .map((f) => fieldLabel(t, f))
          .join(listSeparator(locale)),
    ],
    [head('before'), (row) => values(row, 'before')],
    [head('after'), (row) => values(row, 'after')],
    [head('reason'), ({ r }) => r.reason],
    [head('undone'), ({ r }) => yes(r.undone)],
  ];
  return sheetOf(
    columns,
    rows.flatMap((r) => r.changes.map((c) => ({ r, c }))),
  );
}
