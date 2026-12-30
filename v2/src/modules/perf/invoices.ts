// The invoices an achievement stands on, and what they earned beside a KPI (Landing 92, V593 and V594): the shapes the
// reads answer, for people with Finance. Nothing here is a KPI's own figure.

/** One linked invoice, as api.achievement_invoices answers it. `revenue` is what Finance counts of it now. */
export type AchievementInvoice = {
  id: string;
  ref: string;
  created_on: string | null;
  pay_state: string | null;
  counted: boolean;
  revenue: number | null;
  provisional: boolean;
};

/** An invoice as the search offers it: recorded here (`manual`) or read from a file (`import`). */
export type InvoiceHit = {
  invoice_id: string;
  ref: string;
  source: 'manual' | 'import';
  customer_name: string | null;
  created_on: string | null;
};

/** What the invoices under a KPI's achievements of the month earned (api.kpi_linked_revenue). */
export type LinkedRevenue = {
  plan_id: string;
  category_id: string;
  invoices: number;
  revenue: number;
  provisional: boolean;
};

const words = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** A credit note or a wallet top-up is not a sale: an achievement does not stand on one, and the database refuses it. */
const NOT_A_SALE = ['credit_note', 'wallet_topup'];

/** api.finance_search's rows as the picker offers them; anything it cannot link is left out. */
export function invoiceHitsOf(answer: unknown): InvoiceHit[] {
  if (!Array.isArray(answer)) return [];
  return (answer as Record<string, unknown>[]).flatMap((r) => {
    const invoice_id = words(r?.invoice_id);
    const ref = words(r?.ref);
    const source = r?.source === 'manual' || r?.source === 'import' ? r.source : null;
    if (!invoice_id || !ref || !source || NOT_A_SALE.includes(String(r.kind))) return [];
    return [{ invoice_id, ref, source, customer_name: words(r.customer_name), created_on: words(r.created_on) }];
  });
}

/** The line of one KPI, or none: a KPI with no linked invoice says nothing about money. */
export const linkedOf = (rows: LinkedRevenue[] | null, kpi: { plan_id: string; category_id: string }) =>
  rows?.find((r) => r.plan_id === kpi.plan_id && r.category_id === kpi.category_id) ?? null;
