import { rpc } from '@/core/db/rpc';
import { sheetOf, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import type { Kind, ReportRow, ReportsAnswer } from '../types';
import { periodName, reportName, type Speak } from './outline';

/** The list of reports as a file (V800): the rows on screen, or every year's the reader may open. */
export async function reportsSheet(
  w: SheetWords,
  t: Speak,
  person: (id: string) => string,
  answer: ReportsAnswer,
  /** The rows on screen; none for every year's. */
  shown: ReportRow[] | null,
): Promise<Sheet> {
  const kinds = new Map(answer.kinds.map((k) => [k.id, k]));
  const years = shown
    ? []
    : await Promise.all(
        answer.years.map((p_year) => rpc('reports', { p_year }, { retry: true }) as unknown as Promise<ReportsAnswer>),
      );
  for (const y of years) for (const k of y.kinds) kinds.set(k.id, k);
  const rows = shown ?? [...new Map(years.flatMap((y) => y.rows).map((r) => [r.id, r])).values()];
  const { head, yes, date, locale } = w;
  const kind = (r: ReportRow): Kind => kinds.get(r.kind_id)!;
  return sheetOf<ReportRow>(
    [
      [head('number'), (r) => r.number],
      [head('report'), (r) => reportName(kind(r), locale, t)],
      [head('period'), (r) => periodName(kind(r), r.from, locale, t, false, r.year_start)],
      [head('from'), (r) => date(r.from)],
      [head('to'), (r) => date(r.to)],
      [head('status'), (r) => t(r.status)],
      [head('version'), (r) => r.edition],
      [head('replaced'), (r) => yes(r.replaced)],
      [head('due'), (r) => date(r.due_on)],
      [head('issuedOn'), (r) => date(r.issued_on)],
      [head('responsible'), (r) => person(r.person_id)],
      [head('sections'), (r) => r.sections],
    ],
    rows,
  );
}
