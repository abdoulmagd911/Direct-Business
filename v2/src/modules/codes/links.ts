import { invoiceHitRoute } from '@/ui/shell/invoice-hit';
import type { CodeDetail, CodeLedgerRow } from './types';

/**
 * Where the code's page leads in Finance (Landing 66, F-10 and F-12). No invoice has a page of its own, so each link
 * opens the Finance Ledger on the part that lists what it names — the same place the top search opens an invoice at.
 */

/**
 * One recorded use → its invoice in the Ledger, on the invoice's own day. A use that is not counted because it is not
 * fully paid yet is listed under "Not yet counted", so the link points there; a counted one, or one kept out by an
 * exclusion, is among the Ledger's rows.
 */
export function invoiceHrefOf(row: Pick<CodeLedgerRow, 'created_on' | 'counted' | 'excluded_by'>): string {
  const waiting = !row.counted && !row.excluded_by;
  return invoiceHitRoute({ created_on: row.created_on, pay_state: waiting ? 'pending' : 'paid' });
}

/**
 * The whole code → the Ledger filtered to it, over the days its recorded uses span, on the Ledger tab. It used to be
 * `/finance?code=…` alone: since Finance has tabs that address opens the Overview, with the Ledger put away, and its
 * period is the page's own, which may hold none of the code's invoices.
 */
export function codeLedgerHref(detail: Pick<CodeDetail, 'code' | 'ledger'>): string {
  const days = detail.ledger
    .map((l) => l.created_on)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const q = new URLSearchParams();
  if (days.length) {
    q.set('period', 'custom');
    q.set('from', days[0]!);
    q.set('to', days[days.length - 1]!);
  }
  q.set('code', detail.code);
  q.set('tab', 'ledger');
  return `/finance?${q.toString()}#finance-ledger`;
}
