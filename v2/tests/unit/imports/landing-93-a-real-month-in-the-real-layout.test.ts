/**
 * Landing 93 (V549, V597, V598): the invoice file as Direct Payments writes it. It names no client number, marks a line above
 * each invoice's items, says which invoices are published and not paid yet, and comes as an Excel file. Every value is made
 * up. Sabotages: tests/sabotage/landing-93-a-real-month.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  buildPreview,
  fullyPaidVerdict,
  normaliseFile,
  parseDate,
  parseStamp,
  planAll,
  routeRows,
  splitByOrganisation,
  toApplyPayload,
  type Ask,
  type ExistingRecord,
} from '@/modules/imports';
import { readExport } from '@/modules/finance/read-export';
import { workbook } from '../partners/xlsx-of';
import { wholeFile } from './whole-file';

const HEADER = ['Type', 'Invoice Reference #', 'Customer Name', 'Customer Email', 'Item Is Taxable', 'Invoice Create Date',
  'Product', 'Item Total Before Discount', 'Item Total After Discount', 'Item Total Tax', 'Item Total', 'Invoice Total',
  'Invoice Status', 'Last Status At', 'Payment Status']; // prettier-ignore
const invoice = (ref: string, customer: string, total: string, status = 'Fully Paid', email = '') => [
  ['invoice', ref, customer, email, '', '06/10/2026 04:19:47 PM', '', '', '', '', '', total, status, '07/10/2026 09:00:00 AM', ''],
  ['group', ref, '', '', '', '', '', '', '', '', '', '', '', '', ''],
  ['item', ref, '', '', 'Yes', '', 'Direct Visa', total, total, '0', total, '', '', '', ''],
]; // prettier-ignore
const read = (...rows: string[][][]) => wholeFile('invoice_export', HEADER, rows.flat());
const stored = (over: Partial<ExistingRecord>): ExistingRecord => ({
  transaction_ref: null, invoice_ref: null, tax_no: null, record_date: '2026-10-06', amount: 1000, wallet_topup: 0,
  cost: null, status_text: 'Fully Paid', status_at: '2026-10-06T10:00:00+03:00', fully_paid: true, provisional: false,
  source_promo: null, product: null, ...over,
}); // prettier-ignore

describe('the file as it is written', () => {
  it('passes over the line above the items without holding it', () => {
    const file = read(invoice('9900000001', 'TEST One Co', '100'));
    expect(file.held).toEqual([]);
    expect(file.records.map((r) => [r.invoice_ref, r.amount, r.items.length])).toEqual([['9900000001', 100, 1]]);
    expect(file.records[0]!.status_at).toBe('2026-10-07T09:00:00+03:00');
  });

  it('keeps an email out of every record and of what is sent to be stored', () => {
    const file = read(invoice('9900000001', 'TEST One Co', '100', 'Fully Paid', 'made.up@example.test'));
    expect(file.emails?.get(2)).toBe('made.up@example.test');
    const sent = toApplyPayload(buildPreview([], file.records, file.held), file.records, {});
    expect(JSON.stringify([file.records, sent])).not.toContain('made.up@example.test');
  });
});

describe('an invoice that is not paid yet (V597)', () => {
  it.each(['Published - Pending Payment', 'Published By System - Pending Payment', 'Overdue', 'Unpaid'])(
    'is read as owed, not as paid: %s',
    (status) => {
      const { records, held } = read(invoice('9900000001', 'TEST One Co', '100', status));
      expect(held).toEqual([]);
      expect(records.map((r) => [r.fully_paid, r.status_text])).toEqual([[false, status]]);
      const p = buildPreview([], records, held);
      expect(p.rows[0]!.whys).toContainEqual({ code: 'owed', values: { status } });
    },
  );

  it('a draft, a cancelled one and a part-paid one are still held', () => {
    for (const status of ['Draft', 'Cancelled', 'Void', 'Partially Paid']) {
      expect(fullyPaidVerdict(status, null)).toMatchObject({ outcome: 'ignored', owed: false });
      expect(read(invoice('9900000001', 'TEST One Co', '100', status)).records).toEqual([]);
    }
  });
});

describe('what stops counting, said before Confirm (V549)', () => {
  const sale = stored({ transaction_ref: '9900000011', invoice_ref: '9900000090' });
  const own = stored({ invoice_ref: '9900000011' });

  it('a stored sale whose own row arrives cancelled', () => {
    const file = read(invoice('9900000011', 'TEST One Co', '1000', 'Cancelled'));
    expect(buildPreview([sale], file.records, file.held).leaving).toEqual({ count: 1, amount: 1000 });
  });

  it('not a sale that its own row still says is paid, when only its billing invoice is cancelled', () => {
    const file = read(invoice('9900000090', 'TEST One Co', '1000', 'Cancelled'));
    expect(buildPreview([sale, own], file.records, file.held).leaving).toEqual({ count: 0, amount: 0 });
    expect(buildPreview([sale], file.records, file.held).leaving).toEqual({ count: 1, amount: 1000 });
  });
});

describe('one file for every organisation, with no client number (V598)', () => {
  const ONE = { id: 'one', name_en: 'TEST Harbour Services', name_ar: 'خدمات تجريبية' };
  const file = read(
    invoice('9900000001', 'TEST Harbour', '100', 'Fully Paid', 'made.up@example.test'),
    invoice('9900000002', 'TEST Harbour', '50'),
    invoice('9900000003', 'TEST Nobody', '70'),
    invoice('9900000004', 'TEST Shared Name', '80'),
  );
  const answer = {
    organisations: [ONE],
    rows: [
      { row_no: 2, partner_id: null, options: ['one'], why: 'maybe' },
      { row_no: 5, partner_id: null, options: ['one'], why: 'maybe' },
      { row_no: 8, partner_id: null, options: [], why: 'nobody' },
      { row_no: 11, partner_id: null, options: [], why: 'names' },
    ],
  };
  const split = (agreed?: ReadonlySet<string>) => splitByOrganisation(file.records, file.held, answer, agreed)!;

  it('asks with the customer name and email the file carries', () => {
    const asked = routeRows(file.records, file.held, file.emails);
    expect(asked[0]).toMatchObject({ customer: 'TEST Harbour', email: 'made.up@example.test' });
    expect(asked[1]).not.toHaveProperty('email');
  });

  it('never places a row by a name nobody said yes to', () => {
    const s = split();
    expect(s.parts).toEqual([]);
    expect(s.suggested.map((x) => [x.customer, x.organisation.id, x.rows.length])).toEqual([
      ['TEST Harbour', 'one', 2],
    ]);
    expect(s.unplaced.map((h) => [h.row_no, h.why])).toEqual([
      [8, { code: 'org_nobody' }],
      [11, { code: 'org_names', values: { customer: 'TEST Shared Name' } }],
    ]);
  });

  it('places the rows of a name a person ticked, and only those', () => {
    const s = split(new Set([split().suggested[0]!.key]));
    expect(s.suggested).toEqual([]);
    expect(s.parts.map((p) => p.records.map((r) => r.invoice_ref))).toEqual([['9900000001', '9900000002']]);
    expect(s.unplaced).toHaveLength(2);
  });

  it('leaves the choice to a person when the name and the email point to two organisations', () => {
    const two = { id: 'two', name_en: 'TEST Garden Services', name_ar: 'حديقة تجريبية' };
    const both = {
      organisations: [ONE, two],
      rows: [2, 5, 8, 11].map((row_no) => ({ row_no, partner_id: null, options: ['one', 'two'], why: 'names' })),
    };
    const placed = (agreed: string[]) => {
      const s = splitByOrganisation(file.records, file.held, both, new Set(agreed))!;
      return [s.parts.map((p) => [p.organisation.id, p.records.length]), s.suggested.every((x) => x.choice)];
    };
    expect(placed([])).toEqual([[], true]);
    expect(placed(['two|TEST Harbour'])).toEqual([[['two', 2]], true]);
    expect(placed(['one|TEST Harbour', 'two|TEST Harbour']), 'both is no answer').toEqual([[], true]);
  });

  it('does not add a billing invoice to the sales it bills', async () => {
    const both = read(invoice('9900000011', 'TEST Harbour', '1000'), invoice('9900000090', 'TEST Harbour', '1000'));
    const s = splitByOrganisation(both.records, both.held, {
      organisations: [ONE],
      rows: [2, 5].map((row_no) => ({ row_no, partner_id: 'one', why: null })),
    })!;
    const ask: Ask = async (name) =>
      name === 'import_ledger'
        ? { records: [{ transaction_ref: '9900000011', invoice_ref: '9900000090', amount_sar: 1000 }] }
        : name === 'finance_import_rule_check'
          ? { excluded: false, numbers: [] }
          : [];
    expect((await planAll(ask, s)).map((p) => p.revenue)).toEqual([1000]);
  });
});

describe('a billing invoice the file marks: a tax invoice number and no sale branch (V549)', () => {
  const WITH = [...HEADER, 'Invoice Number', 'Sale Branch'];
  const marked = (header: string[], ...rows: [string, string, string, string?][]) =>
    wholeFile(
      'invoice_export',
      header,
      rows.map(([ref, number, branch, status]) => [
        ...invoice(ref, 'TEST One Co', '1000', status)[0]!,
        ...(header === WITH ? [number, branch] : []),
      ]),
    );

  it('is told from a sale with a tax invoice of its own, and from a sale with none', () => {
    const file = marked(
      WITH,
      ['9900000013', 'DPIN-T-1', ''],
      ['9900000014', 'DPIN-T-2', 'TEST Branch'],
      ['9900000015', '', 'TEST Branch'],
      ['9900000016', '', ''],
    );
    expect(file.records.map((r) => r.billing)).toEqual([true, false, false, false]);
    const p = buildPreview([], file.records, file.held);
    expect(p.rows.map((r) => r.whys.some((w) => w.code === 'billing'))).toEqual([true, false, false, false]);
    expect(toApplyPayload(p, file.records, {}).rows.map((r) => r.billing)).toEqual([true, false, false, false]);
  });

  it('is not guessed in a file without those columns: the file is not read (V852)', () => {
    const file = normaliseFile('invoice_export', HEADER, invoice('9900000013', 'TEST One Co', '1000'));
    expect(file.records).toEqual([]);
    expect(file.fileWhy).toMatchObject({
      code: 'file_columns',
      values: { columns: 'Name, Invoice Number, Sale Branch' },
    });
  });

  it('adds nothing to the revenue shown before Confirm, and takes nothing off it when cancelled', async () => {
    const file = marked(WITH, ['9900000013', 'DPIN-T-1', ''], ['9900000015', '', 'TEST Branch']);
    const s = splitByOrganisation(file.records, file.held, {
      organisations: [{ id: 'one', name_en: 'TEST One Co', name_ar: 'جهة' }],
      rows: [2, 3].map((row_no) => ({ row_no, partner_id: 'one', why: null })),
    })!;
    const ask: Ask = async (name) =>
      name === 'import_ledger' ? { records: [] } : name.endsWith('rule_check') ? { excluded: false, numbers: [] } : [];
    expect((await planAll(ask, s)).map((p) => p.revenue)).toEqual([1000]);
    const cancelled = marked(WITH, ['9900000013', 'DPIN-T-1', '', 'Cancelled']);
    const held = buildPreview([stored({ invoice_ref: '9900000013' })], cancelled.records, cancelled.held);
    expect(held.leaving).toEqual({ count: 0, amount: 0 });
  });

  it('says so when it alone is cancelled and its sales still count', () => {
    const cancelled = marked(WITH, ['9900000090', 'DPIN-T-1', '', 'Cancelled']);
    const sale = stored({ transaction_ref: '9900000011', invoice_ref: '9900000090' });
    const p = buildPreview([sale, stored({ invoice_ref: '9900000011' })], cancelled.records, cancelled.held);
    expect(p.rows[0]!.whys).toContainEqual({ code: 'billing_cancelled', values: { status: 'Cancelled' } });
  });
});

describe('the Excel file itself (V598)', () => {
  const cell = (v: string) => `<c t="inlineStr"><is><t>${v}</t></is></c>`;
  const sheet = (rows: string[][]) => rows.map((r) => `<row>${r.map(cell).join('')}</row>`).join('');
  const asFile = (name: string, bytes: Uint8Array) =>
    ({
      name,
      arrayBuffer: async () => bytes.slice().buffer,
      text: async () => new TextDecoder().decode(bytes),
    }) as File;

  it('is read like a CSV, from the sheet whose headings are known', async () => {
    const rows = invoice('9900000001', 'TEST One Co', '100');
    const book = workbook([
      { name: 'Notes', xml: sheet([['Made up']]) },
      { name: 'Invoices', xml: sheet([HEADER, ...rows]) },
    ]);
    const got = await readExport(asFile('made-up.xlsx', book));
    if ('problem' in got) throw new Error(got.problem);
    const file = wholeFile('invoice_export', got.rows[0]!, got.rows.slice(1));
    expect(file.records.map((r) => [r.invoice_ref, r.amount, r.record_date])).toEqual([
      ['9900000001', 100, '2026-10-06'],
    ]);
  });

  it('says what is wrong with one that cannot be read', async () => {
    expect(await readExport(asFile('made-up.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])))).toEqual({
      problem: 'old_excel',
    });
  });

  it('reads a date Excel keeps as a number of days', () => {
    expect(parseDate('46301')).toBe('2026-10-06');
    expect(parseStamp('46301.6803935185')).toBe('2026-10-06T16:19:46+03:00');
    expect(parseDate('9900000001')).toBeNull();
  });
});
