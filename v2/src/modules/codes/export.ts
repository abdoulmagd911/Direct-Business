import { sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import type { CodeRow } from './types';

/**
 * Discount codes as a file (V800): the rows given; a code with no counted use has no figure, never 0. Without Finance
 * what a code collected has no column, as on the page (V843).
 */
export function codesSheet({ head, date, pick, t }: SheetWords, rows: CodeRow[], moneyOpen: boolean): Sheet {
  const collected: Column<CodeRow>[] = moneyOpen ? [[head('totalCollected'), (r) => r.total_collected]] : [];
  return sheetOf<CodeRow>(
    [
      [head('code'), (r) => r.code],
      [head('partner'), (r) => pick(r.partner_name, r.partner_name_ar)],
      [head('status'), (r) => t(`pages.codes.filter.${r.state}`)],
      [head('validFrom'), (r) => date(r.valid_from)],
      [head('validTo'), (r) => date(r.valid_to)],
      [head('totalDiscount'), (r) => r.total_discount],
      ...collected,
      [head('invoices'), (r) => r.units],
    ],
    rows,
  );
}
