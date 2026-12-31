// The Confirm call's payload, built from the preview the person already saw.
//
// One row per preview row that is written (held rows are never in it — they travel
// apart as `held`, with their reasons, and the database counts them as excluded).
// A row is the normalised record as the apply function reads it: `row_no` is the
// spreadsheet row number (header is row 1), and the money fields carry the
// normaliser's own names (`amount`, `wallet_topup`, `cost`, `promo_before` …),
// because that is what work.import_apply reads. Duplicate choices travel as
// `decisions`: a kept duplicate is written, a skipped one is counted unchanged.
import type { ExistingRecord } from './preview';
import type { HeldRow, NormalisedRow } from './normalise';
import type { Preview, PreviewDecisions } from './preview';

export type ApplyRow = Record<string, unknown>;

export function toApplyPayload(
  preview: Preview,
  records: NormalisedRow[],
  decisions: PreviewDecisions,
): { rows: ApplyRow[]; held: HeldRow[]; decisions: PreviewDecisions } {
  const byRowNo = new Map(records.map((r) => [r.rowNos[0] ?? 2, r]));
  // An invoice that does not count is sent only to be written over the one already stored (V541); if that one is gone
  // by the time it arrives, the database holds it with the reason it carries.
  const onlyStored = new Map(preview.onlyStored.map((h) => [h.row_no, h]));
  const rows: ApplyRow[] = [];
  for (const p of preview.rows) {
    if (p.outcome === 'excluded') continue;
    const only = onlyStored.get(p.row_no);
    const record = only?.row ?? byRowNo.get(p.row_no);
    if (!record) continue;
    rows.push({
      row_no: record.rowNos[0] ?? 2,
      kind: record.kind,
      transaction_ref: record.transaction_ref,
      invoice_ref: record.invoice_ref,
      tax_no: record.tax_no,
      record_date: record.record_date,
      amount: record.amount,
      wallet_topup: record.wallet_topup,
      cost: record.cost,
      status_text: record.status_text,
      status_at: record.status_at,
      fully_paid: record.fully_paid,
      audit_required: record.audit_required,
      provisional: record.provisional,
      product: record.product,
      expense_gate: record.expense_gate,
      source_promo: record.source_promo,
      promo_before: record.promo_before,
      promo_discount: record.promo_discount,
      promo_after: record.promo_after,
      direct_url: record.direct_url,
      direct_ref: record.direct_ref,
      duplicate: p.duplicate,
      ...(only ? { only_stored: true, reason: only.reason } : {}),
      // Landing 47 (A4): an expense row carries its Approved lines; the database keys each one and counts it once
      ...(record.kind === 'expense' ? { lines: record.lines } : {}),
      // V547: an invoice carries who and where, and its own lines with their products
      ...(record.kind === 'invoice'
        ? {
            customer: record.customer,
            client_id: record.client_id,
            branch: record.branch,
            salesman: record.salesman,
            ...(record.billing === null ? {} : { billing: record.billing }),
            items: record.items,
          }
        : {}),
    });
  }
  // One that was never stored goes too when the file says when its status was set: the database stores nothing, holds it with
  // the same reason, and remembers the status, so an older file read later does not bring it in as paid (V546).
  const remembered = preview.problems.filter((h) => h.row?.kind === 'invoice' && h.row.status_at !== null);
  for (const h of remembered) {
    const r = h.row!;
    rows.push({
      row_no: h.row_no,
      kind: 'invoice',
      invoice_ref: r.invoice_ref,
      status_text: r.status_text,
      status_at: r.status_at,
      fully_paid: false,
      only_stored: true,
      reason: h.reason,
    });
  }
  return {
    rows,
    held: preview.problems
      .filter((h) => !remembered.includes(h))
      .map(({ row_no, reason, why, billing_number }) => ({
        row_no,
        reason,
        ...(why ? { why } : {}),
        ...(billing_number ? { billing_number } : {}),
      })),
    decisions,
  };
}

/** One stored import row, as api.import_ledger answers it. */
export type ImportLedgerRecord = {
  transaction_ref?: unknown;
  invoice_ref?: unknown;
  tax_no?: unknown;
  record_date?: unknown;
  amount_sar?: unknown;
  wallet_topup_sar?: unknown;
  cost_sar?: unknown;
  status_text?: unknown;
  status_at?: unknown;
  fully_paid?: unknown;
  provisional?: unknown;
  source_promo?: unknown;
  product?: unknown;
};

const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/**
 * The stored rows for one partner, in the shape buildPreview matches against: what
 * is already there decides whether an incoming row is new, updated, or unchanged.
 * Anything the ledger does not answer is treated as absent, never invented.
 */
export function existingFromImportLedger(answer: unknown): ExistingRecord[] {
  const rows = (answer as { records?: unknown } | null)?.records;
  if (!Array.isArray(rows)) return [];
  return (rows as ImportLedgerRecord[]).map((r) => ({
    transaction_ref: textOrNull(r.transaction_ref),
    invoice_ref: textOrNull(r.invoice_ref),
    tax_no: textOrNull(r.tax_no),
    record_date: textOrNull(r.record_date),
    amount: numOrNull(r.amount_sar),
    wallet_topup: typeof r.wallet_topup_sar === 'number' ? r.wallet_topup_sar : 0,
    cost: numOrNull(r.cost_sar),
    status_text: textOrNull(r.status_text),
    status_at: textOrNull(r.status_at),
    fully_paid: r.fully_paid === true,
    provisional: r.provisional === true,
    source_promo: textOrNull(r.source_promo),
    product: textOrNull(r.product),
  }));
}
