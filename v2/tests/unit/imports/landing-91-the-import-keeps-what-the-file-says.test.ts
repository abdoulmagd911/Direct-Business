/**
 * Landing 91 (V547): what a file says of an invoice and of an expense travels to the database: customer, client number,
 * branch, salesman, each line with its product, and each approved expense with its supplier. Every value is made up.
 * Sabotages: tests/sabotage/landing-91-finance-once.mjs.
 */
import { describe, expect, it } from 'vitest';
import { buildPreview, toApplyPayload } from '@/modules/imports';
import { wholeFile } from './whole-file';

const HEADER = [
  'Type',
  'Invoice Reference #',
  'Customer Name',
  'Client ID #',
  'Sale Branch',
  'Salesman',
  'Item Is Taxable',
  'Invoice Create Date',
  'Invoice Status',
  'Invoice Total',
  'Product',
  'Name',
  'Qty',
  'Item Unit Price',
  'Item Discount',
  'Item Total',
  'Email',
];
const head = [
  'invoice', '9900000001', 'TEST One Co', '990571', 'TEST Branch', 'Test Seller', '', '2026-10-05', 'Fully Paid', '1000',
  '', '', '', '', '', '', 'made.up@example.test',
]; // prettier-ignore
const item = (product: string, name: string, total: string) => [
  'item', '9900000001', '', '', '', '', 'Yes', '', '', '', product, name, '2', '350', '0', total, '',
]; // prettier-ignore
const lines = [item('Direct Flights', 'Made up flight', '700'), item('Direct Hotels', 'Made up night', '300')];
const sent = (rows: string[][]) => {
  const file = wholeFile('invoice_export', HEADER, rows);
  return toApplyPayload(buildPreview([], file.records, file.held), file.records, {}).rows;
};

describe('an invoice keeps who, where and its lines', () => {
  it('sends the customer, client number, branch, salesman and every line with its product', () => {
    const [row] = sent([head, ...lines]);
    expect(row).toMatchObject({
      invoice_ref: '9900000001',
      amount: 1000,
      customer: 'TEST One Co',
      client_id: '990571',
      branch: 'TEST Branch',
      salesman: 'Test Seller',
      items: [
        { product: 'Direct Flights', name: 'Made up flight', qty: 2, unit_price: 350, discount: 0, total: 700 },
        { product: 'Direct Hotels', name: 'Made up night', total: 300 },
      ],
    });
    expect(JSON.stringify(row)).not.toContain('example.test');
  });

  it('reads an invoice the file carries twice as one, with its lines once', () => {
    expect(sent([head, ...lines, head, ...lines])[0]!.items).toHaveLength(2);
    expect(
      sent([head, lines[0]!, lines[0]!, head, lines[0]!, lines[0]!])[0]!.items,
      'two alike lines stay two',
    ).toHaveLength(2);
    expect(sent([head, lines[0]!, lines[0]!])[0]!.items, 'one copy is left as it is').toHaveLength(2);
  });
});

describe('an expense keeps its supplier', () => {
  it('sends each approved line with its supplier, reference and people', () => {
    const file = wholeFile(
      'transaction_expense_export',
      ['Invoice#', 'Amount (SAR)', 'Expense Type', 'Status', 'Approval/Rejection Date', 'Merchant', 'ID Reference',
        'Submitter', 'Approver/Rejector', 'Created At', 'Submission Date'], // prettier-ignore
      [
        ['TEST-T1', '100', 'Hotel', 'Approved', '2026-10-06', 'TEST Supplier', 'R-1', 'Test Asker', 'Test Approver',
          '2026-10-05', '2026-10-05'], // prettier-ignore
      ],
    );
    const [row] = toApplyPayload(buildPreview([], file.records, file.held), file.records, {}).rows;
    expect(row!.lines).toEqual([
      {
        amount: 100,
        approved_at: '2026-10-06',
        expense_type: 'Hotel',
        supplier: 'TEST Supplier',
        id_reference: 'R-1',
        submitter: 'Test Asker',
        approver: 'Test Approver',
        created_at: '2026-10-05',
        submitted_at: '2026-10-05',
      },
    ]);
  });
});
