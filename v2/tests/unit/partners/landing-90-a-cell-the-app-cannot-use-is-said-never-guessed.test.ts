// Landing 90 (V580): the rows sent to api.partner_import_check, built from the file's cells.
import { describe, expect, it } from 'vitest';
import type { Target } from '@/modules/partners/load/columns';
import { buildRows, clean, finder, namesIn } from '@/modules/partners/load/rows';

const look = {
  type: finder(
    [{ k: 'corporate', n: 'Corporate' }],
    (x) => [x.k, x.n],
    (x) => x.k,
  ),
  owner: finder(
    [{ id: 'p1', n: 'TEST Person' }],
    (x) => [x.n],
    (x) => x.id,
  ),
};
const build = (columns: (Target | null)[], ...body: string[][]) => buildRows(body, columns, 'client', look, 2);
const only = (columns: (Target | null)[], ...cells: string[]) => {
  const b = build(columns, cells);
  return { row: b.rows[0], notes: (b.notes.get(2) ?? []).map((n) => n.code) };
};

describe('a cell', () => {
  it('loses its marks, its wrapper and the ways people write nothing', () => {
    expect(clean('\u200F TEST  One\u00A0')).toBe('TEST One');
    expect(clean('="00123"')).toBe('00123');
    for (const nothing of ['-', ' — ', 'N/A', 'null', 'لا يوجد', '.', '']) expect(clean(nothing)).toBe('');
    expect(clean('A-1')).toBe('A-1');
  });
});

describe('names', () => {
  it('go by their script, whichever column they stand in', () => {
    expect(only(['trade_name_en', 'trade_name_ar'], 'شركة تجريبية', 'TEST Company').row).toMatchObject({
      trade_name_en: 'TEST Company',
      trade_name_ar: 'شركة تجريبية',
    });
    expect(only(['trade_name_en'], 'شركة تجريبية').row).toEqual({ row: 2, trade_name_ar: 'شركة تجريبية' });
  });

  it('are cut only where one cell clearly holds both', () => {
    expect(namesIn('TEST Noor / نور تجريبي')).toEqual({ en: 'TEST Noor', ar: 'نور تجريبي' });
    expect(namesIn('نور تجريبي (TEST Noor)')).toEqual({ en: 'TEST Noor', ar: 'نور تجريبي' });
    expect(namesIn('TEST Noor نور')).toEqual({ en: 'TEST Noor نور' });
    expect(namesIn('TEST A - B')).toEqual({ en: 'TEST A - B' });
    expect(namesIn('TEST (Holding)')).toEqual({ en: 'TEST (Holding)' });
  });

  it('a total line and a blank line are not organisations', () => {
    const b = build(
      ['trade_name_en', 'client_id'],
      ['TEST One', '1'],
      ['', ''],
      ['Total', '55'],
      ['الإجمالي', ''],
      ['', 'Total'],
    );
    expect(b.rows.map((r) => r.row)).toEqual([2]);
    expect([b.blank, b.totals]).toEqual([1, 3]);
  });
});

describe('numbers', () => {
  it('reads several in one cell, Arabic digits, and a number Excel wrote with .0', () => {
    expect(only(['client_id', 'client_kind'], '١٠٠١ / 1002.0\n1003, 1001', 'Pre-paid').row!.client_ids).toEqual([
      { value: '1001', kind: 'prepaid' },
      { value: '1002', kind: 'prepaid' },
      { value: '1003', kind: 'prepaid' },
    ]);
  });

  it('keeps the zeros a number starts with', () => {
    expect(only(['client_id'], '00123').row!.client_ids).toEqual([{ value: '00123' }]);
  });

  it('never loads a rounded number, a filler number or a word', () => {
    expect(only(['vat'], '3.10123E+14')).toEqual({ row: { row: 2 }, notes: ['rounded'] });
    expect(only(['vat'], `3${'1'.repeat(13)}3`)).toEqual({ row: { row: 2 }, notes: ['placeholder'] });
    expect(only(['vat'], `3${'0'.repeat(13)}3`)).toEqual({ row: { row: 2 }, notes: ['placeholder'] });
    expect(only(['cr'], 'pending')).toEqual({ row: { row: 2 }, notes: ['no_number'] });
    expect(only(['vat'], ['3', '1012239350000', '3'].join('')).notes).toEqual([]);
  });
});

describe('a cell of labelled numbers, as Direct Payments writes it', () => {
  const cell = (type: string, id: string, vat: string) =>
    `Has VAT: ${vat === 'N/A' ? 'No' : 'Yes'}\nID Type: ${type}\nID Number: ${id}\nVAT: ${vat}`;
  it('gives the VAT number from its line and never as a CR number', () => {
    expect(only(['cr'], cell('VAT Number', '300000000000993', '300000000000993'))).toEqual({
      row: { row: 2, vat: ['300000000000993'] },
      notes: [],
    });
    // the VAT column of the file goes first
    expect(
      only(['vat', 'cr'], '300000000000983', cell('VAT Number', '300000000000993', '300000000000993')).row,
    ).toEqual({
      row: 2,
      vat: ['300000000000983'],
    });
  });
  it('takes the ID number as the CR only when its type is one', () => {
    expect(only(['cr'], cell('Commercial Registration', '20099001', 'N/A'))).toEqual({
      row: { row: 2, cr: ['20099001'] },
      notes: [],
    });
    expect(only(['cr'], cell('700 Number', '80099001', 'N/A'))).toEqual({
      row: { row: 2, cr: ['80099001'] },
      notes: [],
    });
    expect(only(['cr'], cell('General Authority for Investment License', '99120', 'N/A'))).toEqual({
      row: { row: 2 },
      notes: ['other_id'],
    });
  });
});

describe('the rest', () => {
  it('a contact takes the first good e-mail and phone, and says when there were more', () => {
    expect(
      only(
        ['contact_name_en', 'contact_email', 'contact_phone'],
        'TEST Contact',
        'nope; a@test.example, b@test.example',
        '0500000001 / 0500000002',
      ),
    ).toEqual({
      row: { row: 2, contact: { name_en: 'TEST Contact', email: 'a@test.example', phone: '0500000001' } },
      notes: ['only_first', 'only_first'],
    });
    expect(only(['contact_name_en'], 'سارة تجريبية').row!.contact).toEqual({ name_en: 'سارة تجريبية' });
    expect(only(['contact_email', 'contact_phone'], 'none at all', '123').notes).toEqual(['bad_email', 'bad_phone']);
  });

  it('a type, a person, a kind or a day it cannot read is said', () => {
    const c: Target[] = ['type', 'owner', 'client_kind', 'client_since'];
    expect(only(c, 'corporates', 'test person', 'آجل', '31/01/2024').row).toEqual({
      row: 2,
      type: 'corporate',
      owner_id: 'p1',
      client_since: '2024-01-31',
    });
    expect(only(c, 'Zebra', 'Nobody', 'cash', '01/09/1445').notes).toEqual([
      'unknown_kind',
      'bad_date',
      'unknown_type',
      'unknown_owner',
    ]);
    expect(only(c, '', '', '', '2099-01-01').notes).toEqual(['bad_date']);
  });

  it('reads a column of days one way: a day past 12 settles the order for all of them', () => {
    const b = build(['client_since'], ['02/03/2024'], ['01/31/2024']);
    expect(b.rows.map((r) => r.client_since)).toEqual(['2024-02-03', '2024-01-31']);
  });

  it('two people with one name are nobody', () => {
    const f = finder(
      [{ id: '1' }, { id: '2' }],
      () => ['TEST Same'],
      (x) => x.id,
    );
    expect(f('TEST Same')).toBeUndefined();
  });
});
