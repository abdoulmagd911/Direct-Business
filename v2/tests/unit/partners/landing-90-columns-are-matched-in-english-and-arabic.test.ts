// Landing 90 (V580): each column of a file is offered the field its heading names; a person may change it.
import { describe, expect, it } from 'vitest';
import { guessColumns, headingRow, readHeading, targetsOf } from '@/modules/partners/load/columns';
import { kindOf } from '@/modules/partners/load/rows';

const fits = (t: string, v: string) =>
  t === 'client_kind' ? !!kindOf(v) : t === 'type' ? v === 'Corporate' : v === 'TEST Person';
const guess = (
  headings: string[],
  row: string[] = headings.map(() => 'x'),
  side: 'client' | 'supplier_partner' = 'client',
) => guessColumns(headings, [row], side, fits);

describe('the headings of the corporate clients export', () => {
  it('finds the names, numbers and contact, and leaves the money and the ID papers alone', () => {
    const headings = [
      'ID',
      'Legal Name',
      'Legal Name (Arabic)',
      'Trading Name',
      'Payment Mode',
      'Billing Cycle',
      'VAT Number',
      'ID Type',
      'ID Number',
      'Registration Numbers',
      'Contact Email',
      'Contact Name',
      'Contact Phone',
      'Customer Type',
      'Credit Limit',
      'Credit Term Days',
      'Tender No.',
      'Tender Amount',
    ];
    const row = headings.map(() => 'x');
    row[4] = 'Postpaid';
    row[13] = 'Corporate';
    expect(guess(headings, row)).toEqual([
      'client_id',
      'official_name_en',
      'official_name_ar',
      'trade_name_en',
      'client_kind',
      null,
      'vat',
      null,
      null,
      'cr',
      'contact_email',
      'contact_name_en',
      'contact_phone',
      'type',
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('a heading', () => {
  it.each([
    ['اسم الشركة', 'trade_name_en'],
    ['الإسم التجاري', 'trade_name_en'],
    ['اسم الشركه', 'trade_name_en'],
    ['رقم العميل', 'client_id'],
    ['الرقم الضريبي', 'vat'],
    ['السجل التجاري', 'cr'],
    ['البريد الإلكتروني', 'contact_email'],
    ['رقم الجوّال', 'contact_phone'],
    ['المدينة', 'city'],
    ['CLIENT_ID', 'client_id'],
    ['clientId', 'client_id'],
    ['C.R. No.', 'cr'],
    ['E-mail', 'contact_email'],
    ['Main contact phone number (work)', 'contact_phone'],
  ])('%s', (heading, target) => {
    expect(readHeading(heading)?.target).toBe(target);
  });

  it.each(['', 'ID Type', 'نوع الهوية', 'رقم المنافسة', 'قيمة المنافسة', 'Credit limit (SAR)', 'Something else'])(
    'says nothing: %s',
    (h) => {
      expect(readHeading(h)).toBeNull();
    },
  );
});

describe('the match', () => {
  it('uses a field once, by the surest heading, but reads every column of client numbers', () => {
    expect(guess(['Work email address', 'Email', 'Email', 'Client ID', 'Account number'])).toEqual([
      null,
      'contact_email',
      null,
      'client_id',
      'client_id',
    ]);
  });

  it('does not offer a type, a person or a payment word whose column holds none', () => {
    expect(guess(['Type', 'Account manager', 'Payment mode'], ['Zebra', 'Nobody', 'Bank transfer'])).toEqual([
      null,
      null,
      null,
    ]);
    expect(guess(['Type', 'Account manager', 'Payment mode'], ['Corporate', 'TEST Person', 'Pre-paid'])).toEqual([
      'type',
      'owner',
      'client_kind',
    ]);
  });

  it('has no client number on the supplier side', () => {
    expect(guess(['ID', 'Supplier name'], undefined, 'supplier_partner')).toEqual([null, 'trade_name_en']);
    expect(targetsOf('supplier_partner')).not.toContain('client_id');
  });

  it('finds the headings under a title and blank lines', () => {
    expect(
      headingRow([[''], ['Clients of 2026'], [], ['ID', 'Trading name', 'City'], ['1', 'TEST One', 'Riyadh']]),
    ).toBe(3);
    expect(
      headingRow([
        ['foo', 'bar'],
        ['1', '2'],
      ]),
    ).toBe(0);
  });
});

describe('the kind of client', () => {
  it.each(['منافسة', 'منافسات', 'مناقصة', 'مناقصات', 'Tender'])(
    'a tender, in the word of today or the one before: %s',
    (w) => {
      expect(kindOf(w)).toBe('tender');
    },
  );
});
