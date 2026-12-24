// Landing 87 (V542): one invoice sits under one organisation. The database says which rows of a file carry an invoice or
// transaction number another organisation already has (api.import_elsewhere), and holds the same rows again when the
// import is confirmed. The same answer names an invoice that a newer file already said does not count, though it was never
// stored (V546). This file only asks, and applies the answer to the preview.
import { whyText, type Why } from './reasons';
import type { HeldRow, NormalisedRow } from './normalise';

type Elsewhere = { row_no: number; name_en: string | null; name_ar: string | null; newer_status: string | null };

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** api.import_elsewhere's answer; anything that is not such an answer is null (a failed read). */
export function elsewhereOf(answer: unknown): Elsewhere[] | null {
  if (!Array.isArray(answer)) return null;
  const out: Elsewhere[] = [];
  for (const a of answer as Record<string, unknown>[]) {
    if (typeof a?.row_no !== 'number') return null;
    out.push({
      row_no: a.row_no,
      name_en: text(a.name_en),
      name_ar: text(a.name_ar),
      newer_status: text(a.newer_status),
    });
  }
  return out;
}

/** What the read is asked: each row's number and the two numbers it can be known by. */
export function elsewhereRows(records: NormalisedRow[]): Record<string, unknown>[] {
  return records
    .filter((r) => r.kind !== 'promo')
    .map((r) => ({
      row_no: r.rowNos[0] ?? 2,
      kind: r.kind,
      transaction_ref: r.transaction_ref,
      invoice_ref: r.invoice_ref,
      status_at: r.status_at,
    }));
}

/** The rows another organisation already has leave the records and join the held rows, naming that organisation. */
export function applyElsewhere(
  records: NormalisedRow[],
  held: HeldRow[],
  found: Elsewhere[],
): { records: NormalisedRow[]; held: HeldRow[] } {
  const byRow = new Map(found.map((f) => [f.row_no, f]));
  const outHeld = [...held];
  const outRecords = records.filter((r) => {
    const rowNo = r.rowNos[0] ?? 2;
    const f = r.kind === 'promo' ? undefined : byRow.get(rowNo);
    if (!f) return true;
    const organisation = f.name_en ?? f.name_ar;
    const why: Why = f.newer_status
      ? { code: 'newer_status', values: { status: f.newer_status } }
      : organisation
        ? { code: 'stored_elsewhere', values: { organisation, organisation_ar: f.name_ar ?? organisation } }
        : { code: 'stored_no_organisation' };
    outHeld.push({
      row_no: rowNo,
      reason: whyText(why),
      why,
      ...(r.kind === 'invoice' && r.billing && r.invoice_ref && !f.newer_status
        ? { billing_number: r.invoice_ref }
        : {}),
    });
    return false;
  });
  return { records: outRecords, held: outHeld };
}
