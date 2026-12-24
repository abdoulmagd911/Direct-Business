import { rpc } from '@/core/db/rpc';
import { readToEnd, sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { formatFileSize } from '@/ui/record/file-size';
import { RECORD_TYPE_KEY } from './screens/files-archive-constants';
import type { AllFilesAnswer, AllFilesRow } from './types';

/** What All files asks api.all_files, without the page of it: the filters on screen. */
export type FilesAsked = Partial<
  Record<
    | 'p_entity'
    | 'p_record'
    | 'p_kind'
    | 'p_uploader'
    | 'p_from'
    | 'p_to'
    | 'p_purpose'
    | 'p_side'
    | 'p_status'
    | 'p_search'
    | 'p_sort',
    string
  >
>;

/** The list of files as a file (V780) — what each is and where it belongs, never the files themselves. */
export async function filesSheet(w: SheetWords, asked: FilesAsked): Promise<Sheet> {
  const rows = await readToEnd(
    (p_limit, p_offset) =>
      rpc(
        'all_files',
        { ...asked, p_locale: w.locale, p_limit, p_offset },
        { retry: true },
      ) as unknown as Promise<AllFilesAnswer>,
    100,
    (f) => f.link_id,
  );
  const { head, date, pick, t } = w;
  const word = (key: string, raw: string) => (t.has(key) ? t(key) : raw);
  const columns: Column<AllFilesRow>[] = [
    [head('name'), (f) => f.original_name],
    [head('kind'), (f) => pick(f.kind_en, f.kind_ar)],
    [head('purpose'), (f) => word(`partners.archive.purposes.${f.purpose}`, f.purpose)],
    [head('status'), (f) => word(`partners.archive.statuses.${f.status}`, f.status)],
    [head('size'), (f) => formatFileSize(f.size, t, w.locale)],
    [head('recordType'), (f) => t(`partners.archive.recordTypes.${RECORD_TYPE_KEY[f.entity_table] ?? 'other'}`)],
    [head('record'), (f) => f.record_label],
    [head('addedBy'), (f) => f.added_by_name],
    [head('addedAt'), (f) => date(f.added_at)],
    [head('reviewOn'), (f) => date(f.review_on)],
  ];
  return sheetOf(columns, rows);
}
