// V837: an amount of an invoice file that is written and cannot be read is never taken as 0. Its invoice is held, on the row
// of that amount, with what is written there; the rest of the file is read as before.
import { describe, expect, it } from 'vitest';
import { normaliseFile } from '@/modules/imports/normalise';
import { whyOf } from '@/modules/imports/reasons';

const HEADER = ['Type', 'Invoice Reference #', 'Invoice Create Date', 'Invoice Status', 'Last Status At', 'Invoice Total', 'Product', 'Name', 'Item Total']; // prettier-ignore
const invoice = (ref: string, total: string, status = 'Fully Paid', at = '2026-07-06 10:00') =>
  ['invoice', ref, '2026-07-05', status, at, total, '', '', '']; // prettier-ignore
const item = (ref: string, total: string, product = 'Direct Hotels') =>
  ['item', ref, '', '', '', '', product, 'Made up', total]; // prettier-ignore
const read = (...rows: string[][]) => normaliseFile('invoice_export', HEADER, rows);
const heldOf = (file: ReturnType<typeof read>) => file.held.map((h) => [h.row_no, h.why?.code, h.why?.values?.written]);

describe('an amount that cannot be read', () => {
  it('on an item holds the invoice and names the row and what it says', () => {
    const file = read(
      invoice('9900000001', '1000'),
      item('9900000001', '700'),
      item('9900000001', '#REF!', 'Direct Wallet'),
      invoice('9900000002', '500'),
      item('9900000002', '500'),
    );
    expect(heldOf(file)).toEqual([[4, 'item_total', '#REF!']]);
    expect(file.held[0]!.reason).toBe('Item total "#REF!" cannot be read, so its invoice is not counted');
    expect(whyOf(file.held[0]!.reason)).toEqual(file.held[0]!.why);
    expect(file.records.map((r) => [r.invoice_ref, r.amount])).toEqual([['9900000002', 500]]);
  });

  it('on the invoice is not replaced by the sum of its items', () => {
    const file = read(invoice('9900000001', 'n/a'), item('9900000001', '700'));
    expect(heldOf(file)).toEqual([[2, 'invoice_total', 'n/a']]);
    expect(file.records).toEqual([]);
  });

  it('is forgotten when a newer copy of the invoice says it well', () => {
    const file = read(
      invoice('9900000001', 'n/a'),
      invoice('9900000001', '700', 'Fully Paid', '2026-07-07 10:00'),
      item('9900000001', '700'),
    );
    expect(file.held).toEqual([]);
    expect(file.records[0]).toMatchObject({ amount: 700 });
  });

  it('still lets a cancelled invoice stop counting', () => {
    const file = read(invoice('9900000001', '1000', 'Cancelled'), item('9900000001', 'n/a'));
    expect(file.held[0]!.row).toMatchObject({ invoice_ref: '9900000001', status_text: 'Cancelled', amount: null });
    expect(file.held[0]!.row!.items).toEqual([]);
  });
});

describe('an amount left blank', () => {
  it('on a wallet top-up holds the invoice, by its product or by its name', () => {
    const named = ['item', '9900000002', '', '', '', '', '', 'رصيد المحفظة', ''];
    const file = read(
      invoice('9900000001', '1000'),
      item('9900000001', '700'),
      item('9900000001', '', 'Direct Wallet'),
      invoice('9900000002', '500'),
      named,
    );
    expect(heldOf(file)).toEqual([
      [4, 'wallet_blank', undefined],
      [6, 'wallet_blank', undefined],
    ]);
    expect(file.records).toEqual([]);
  });

  it('is not a wallet top-up of 0', () => {
    const file = read(
      invoice('9900000001', '700'),
      item('9900000001', '700'),
      item('9900000001', '0', 'Direct Wallet'),
    );
    expect(file.held).toEqual([]);
    expect(file.records[0]).toMatchObject({ amount: 700, wallet_topup: 0 });
  });

  it('on an item does not hold an invoice that has its total', () => {
    const file = read(invoice('9900000001', '700'), item('9900000001', '700'), item('9900000001', ''));
    expect(file.held).toEqual([]);
    expect(file.records[0]).toMatchObject({ amount: 700 });
  });

  it('on an item and on its invoice leaves no amount to count', () => {
    const file = read(invoice('9900000001', ''), item('9900000001', '700'), item('9900000001', ''));
    expect(heldOf(file)).toEqual([[2, 'no_amount', undefined]]);
  });
});
