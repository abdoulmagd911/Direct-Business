/**
 * V851, V852: newer files of Direct Payments call the creation date "Proforma Date". It is read as the creation date, so a
 * sale paid later stays in its own month; a file without a column its figures need is not read, and says which. Every value
 * is made up. Sabotages: tests/sabotage/a-newer-export-keeps-its-dates.mjs.
 */
import { describe, expect, it } from 'vitest';
import { buildPreview, normaliseFile, whyOf, type ExistingRecord } from '@/modules/imports';
import { signatureByKey } from '@/modules/imports/signatures';

const COLUMNS = ['Type', 'Invoice Reference #', 'Customer Name', 'Item Is Taxable', 'Invoice Status', 'Last Status At', 'Last Payment Date', 'Invoice Generate Date', 'Invoice Total', 'Item Total', 'Product', 'Name', 'Invoice Number', 'Sale Branch']; // prettier-ignore
/** Created on 5 July, paid on 9 August. */
const SALE = ['invoice', '9900000001', 'TEST One Co', '', 'Fully Paid', '2026-08-09 10:00', '2026-08-09', '2026-08-01', '1000', '', '', '', '', 'TEST Branch']; // prettier-ignore
const read = (dates: Record<string, string>) =>
  normaliseFile('invoice_export', [...COLUMNS, ...Object.keys(dates)], [[...SALE, ...Object.values(dates)]]);
const day = (dates: Record<string, string>) => {
  const [r] = read(dates).records;
  return [r?.record_date, r?.date_note?.code];
};

describe('the creation date of an invoice (V851)', () => {
  it('is the proforma date in a newer file, not the day it was paid', () => {
    expect(day({ 'Proforma Date': '05/07/2026 04:19:47 PM' })).toEqual(['2026-07-05', undefined]);
    expect(day({ 'Invoice Create Date': '05/07/2026 04:19:47 PM' })).toEqual(['2026-07-05', undefined]);
  });

  it('is the older name in a file with both, and says so when they differ', () => {
    expect(day({ 'Proforma Date': '2026-07-20', 'Invoice Create Date': '2026-07-05' })).toEqual([
      '2026-07-05',
      'dates_differ',
    ]);
    expect(day({ 'Proforma Date': '2026-07-05', 'Invoice Create Date': '2026-07-05' })).toEqual([
      '2026-07-05',
      undefined,
    ]);
  });

  it('is the proforma date where the older name is empty, and the payment date only where both are, said each time', () => {
    expect(day({ 'Invoice Create Date': '', 'Proforma Date': '2026-07-05' })).toEqual([
      '2026-07-05',
      'date_from_proforma',
    ]);
    expect(day({ 'Invoice Create Date': '', 'Proforma Date': '' })).toEqual(['2026-08-09', 'date_from_payment']);
  });

  it('holds the invoice when it is written and cannot be read', () => {
    for (const dates of [
      { 'Proforma Date': '#REF!' },
      { 'Invoice Create Date': '#REF!', 'Proforma Date': '2026-07-05' },
    ]) {
      const file = read(dates as unknown as Record<string, string>);
      expect(file.records).toEqual([]);
      expect(file.held[0]).toMatchObject({ row_no: 2, why: { code: 'invoice_date', values: { written: '#REF!' } } });
      expect(whyOf(file.held[0]!.reason)).toEqual(file.held[0]!.why);
    }
  });
});

describe('one sale in an older file and in a newer one', () => {
  it('stays one sale: the second file changes nothing', () => {
    const stored: ExistingRecord[] = read({ 'Invoice Create Date': '05/07/2026 04:19:47 PM' }).records.map((r) => ({
      transaction_ref: r.transaction_ref,
      invoice_ref: r.invoice_ref,
      tax_no: r.tax_no,
      record_date: r.record_date,
      amount: r.amount,
      wallet_topup: r.wallet_topup,
      cost: r.cost,
      status_text: r.status_text,
      status_at: r.status_at,
      fully_paid: r.fully_paid,
      provisional: r.provisional,
      source_promo: r.source_promo,
      product: r.product,
    }));
    const newer = read({ 'Proforma Date': '05/07/2026 04:19:47 PM' });
    expect(buildPreview(stored, newer.records, newer.held).rows.map((r) => r.outcome)).toEqual(['unchanged']);
  });
});

describe('a file without a column its figures need (V852)', () => {
  it('is not read when it has no creation date, and names the column by both its names', () => {
    const file = normaliseFile('invoice_export', COLUMNS, [SALE]);
    expect(file.records).toEqual([]);
    expect(file.held).toEqual([]);
    expect(file.fileWhy).toEqual({
      code: 'file_columns',
      values: { columns: 'Invoice Create Date / Proforma Date' },
    });
    expect(file.fileProblem).toContain('Invoice Create Date / Proforma Date');
  });

  it('is not read when any other of them is missing, in each kind of file', () => {
    for (const key of ['invoice_export', 'transaction_expense_export'] as const) {
      const s = signatureByKey(key);
      const all = [...s.requiredColumns, ...s.figureColumns.map((c) => c[0]!)];
      expect(normaliseFile(key, all, []).fileProblem, key).toBeNull();
      for (const [name] of s.figureColumns)
        expect(
          normaliseFile(
            key,
            all.filter((c) => c !== name),
            [],
          ).fileWhy?.values?.columns,
        ).toContain(name);
    }
  });

  it('names the columns every figure of each file is worked out from', () => {
    const names = (key: 'invoice_export' | 'transaction_expense_export') =>
      signatureByKey(key).figureColumns.map((c) => c[0]);
    expect(names('invoice_export')).toEqual(['Invoice Create Date', 'Invoice Status', 'Last Status At', 'Invoice Total', 'Item Total', 'Product', 'Name', 'Invoice Number', 'Sale Branch']); // prettier-ignore
    expect(names('transaction_expense_export')).toEqual(['Created At', 'Approval/Rejection Date']);
  });

  it("does not stop a transaction list with no amount and no date: they are the invoice row's own", () => {
    const file = normaliseFile(
      'corporate_transaction_list',
      ['RECEIPT REF.', 'INVOICE ISSUING', 'EXPENSE STATUS'],
      [['9900000011', 'Issued 9900000001', '']],
    );
    expect(file.fileProblem).toBeNull();
    expect(file.records).toMatchObject([
      { transaction_ref: '9900000011', invoice_ref: '9900000001', amount: null, record_date: null },
    ]);
  });
});
