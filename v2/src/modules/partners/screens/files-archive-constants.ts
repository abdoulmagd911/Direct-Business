/** The page sizes the files archive offers: 10 / 25 / 50 / 100, default 25 (FIX-08 F151).
 * Kept in a plain file (no 'use client'): the server page (files-archive-page.tsx) imports these, and a
 * 'use client' file hands a server page placeholder values, which crashed /files with
 * "PAGE_SIZES.includes is not a function". */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/** The message key for a record type (the tables carry dots, which the catalogue reads as nesting). A discount
 *  code's own files sit on its identifier row (F157) and read as a discount code too; a type with no words here
 *  reads as "Other", never as a missing key. */
export const RECORD_TYPE_KEY: Record<string, string> = {
  'work.task': 'task',
  'perf.achievement': 'achievement',
  'my.note': 'note',
  'partner.partner': 'partner',
  'work.import_batch': 'importBatch',
  'partner.campaign_code': 'campaignCode',
  'partner.identifier': 'campaignCode',
};
