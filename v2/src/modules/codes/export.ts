import { sheetOf, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import type { CodeRow } from './types';

/** Discount codes as a file (V800): the rows given; a code with no counted use has no figure, never 0. */
export function codesSheet({ head, date, pick, t }: SheetWords, rows: CodeRow[]): Sheet {
  return sheetOf<CodeRow>(
    [
      [head('code'), (r) => r.code],
      [head('partner'), (r) => pick(r.partner_name, r.partner_name_ar)],
      [head('status'), (r) => t(`pages.codes.filter.${r.state}`)],
      [head('validFrom'), (r) => date(r.valid_from)],
      [head('validTo'), (r) => date(r.valid_to)],
      [head('totalDiscount'), (r) => r.total_discount],
      [head('totalCollected'), (r) => r.total_collected],
      [head('invoices'), (r) => r.units],
    ],
    rows,
  );
}
