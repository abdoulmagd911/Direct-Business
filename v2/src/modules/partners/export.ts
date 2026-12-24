import { rpc } from '@/core/db/rpc';
import { readToEnd, sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { fieldLabel } from '@/ui/record/diff-words';
import { readSheetNames } from './export-names';
import { readFilters, type ListFilters } from './list/filters';
import { nameOf, type ListEntry, type PartnerRow, type PartnersAnswer, type Side } from './types';

/** A list of organisations as a file (V800): this view's, or every one on the side — the archived ones too. */
export async function partnersSheet(
  w: SheetWords,
  everything: boolean,
  view: { side: Side; filters: ListFilters; types: ListEntry[]; tiers: ListEntry[]; priorities: ListEntry[] },
): Promise<Sheet> {
  const { side } = view;
  const filters = everything ? { side, include_archived: true } : readFilters(side, view.filters);
  const [rows, n] = await Promise.all([
    readToEnd(
      (p_limit, p_offset) =>
        rpc(
          'partners',
          { p_filters: filters as never, p_limit, p_offset },
          { retry: true },
        ) as unknown as Promise<PartnersAnswer>,
      500,
      (r) => r.id,
    ),
    readSheetNames(w),
  ]);
  const { head, yes, date } = w;
  const entry = (list: ListEntry[], is: (x: ListEntry) => boolean) => nameOf(list.find(is), w.locale);
  const sideOf = (r: PartnerRow) => r.sides.find((s) => s.side === side);
  // the side's own added fields, each a column under its name
  const added = [...new Set(rows.flatMap((r) => Object.keys(sideOf(r)?.fields ?? {})))];
  const columns: Column<PartnerRow>[] = [
    [head('number'), (r) => r.number],
    [head('nameEn'), (r) => r.trade_name_en],
    [head('nameAr'), (r) => r.trade_name_ar],
    [head('type'), (r) => entry(view.types, (x) => x.key === r.type)],
    [head('status'), (r) => w.t(`partners.status.${r.status ?? 'none'}`)],
    [head('responsible'), (r) => n.person(r.owner_id)],
    [head('tier'), (r) => entry(view.tiers, (x) => x.id === sideOf(r)?.tier_id)],
    [head('priority'), (r) => entry(view.priorities, (x) => x.id === r.priority_id)],
    [head('keyPartner'), (r) => yes(r.key_partner)],
    [head('since'), (r) => date(sideOf(r)?.since)],
    [head('until'), (r) => date(sideOf(r)?.until)],
    [head('lastActivity'), (r) => date(r.last_activity_on)],
    [head('flags'), (r) => r.flags.map((f) => w.t(`partners.flags.${f}`)).join(', ')],
    [head('archived'), (r) => yes(r.archived)],
    [head('addedAt'), (r) => date(r.created_at)],
    ...added.map((key): Column<PartnerRow> => [
      fieldLabel(w.t, key),
      (r) => {
        const v = sideOf(r)?.fields[key];
        if (typeof v === 'boolean') return yes(v);
        return typeof v === 'number' ? v : typeof v === 'string' ? date(v) : '';
      },
    ]),
  ];
  return sheetOf(columns, rows);
}
