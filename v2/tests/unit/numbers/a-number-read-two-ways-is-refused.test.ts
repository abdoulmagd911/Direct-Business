// V841, V842 — a typed number that can be read two ways is refused, and a file's number is read as the sheet shows it.
// Before: "12,5" was sent as 125 by every form, and 0.07 in a spreadsheet was read as 7. Values are made up.
// Sabotage: tests/sabotage/numbers-read-one-way.mjs.
import { describe, expect, it } from 'vitest';
import { formatMoney } from '@/core/i18n/format';
import { readNumber } from '@/core/numbers/read';
import { isNumber as isScore } from '@/modules/appraisal/scoring';
import { isNumber as isSetup } from '@/modules/appraisal/setup';
import { amountOf } from '@/modules/finance/invoice-form';
import { parseMoney } from '@/modules/imports/money';
import { normaliseFile } from '@/modules/imports/normalise';
import { plainNumber, readFile } from '@/modules/partners/load/read-file';
import { emptyResult, resultProblems, resultValues } from '@/modules/perf/result';
import { readDealValue } from '@/modules/perf/screens/LogAchievement';
import { typedNumber } from '@/modules/pipeline/board';
import { numberIn } from '@/modules/reports/screens/FiguresDialog';
import { parseCreditLimit } from '@/modules/settings/credit-limit';
import { readAmount } from '@/ui/grid/rows';
import { workbook } from '../partners/xlsx-of';

const MARKS = [...'\u200e\u200f\u061c\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069'];
const TWO_WAYS = ['12,5', '12,50', '1.250', '1.250,50', '1,25,0', '12 5', '0,125', '1 250,000', '1,250 000', '١٢٬٥'];

describe('V841 — a typed number', () => {
  it('is read in Latin, Arabic and Eastern digits, with thousands apart or not', () => {
    for (const [typed, read] of [
      ['1250', '1250'],
      ['1,250', '1250'],
      ['1,250,000.50', '1250000.50'],
      ['1 250 000', '1250000'],
      ['1\u00a0250', '1250'],
      ['١٬٢٥٠٫٥', '1250.5'],
      ['١٢٫٥', '12.5'],
      ['۱۲۵۰', '1250'],
      ['.5', '0.5'],
      [' -12.5 ', '-12.5'],
      ['0', '0'],
    ] as const)
      expect(readNumber(typed), typed).toBe(read);
  });

  it('is read with the unseen direction marks the app itself writes on an Arabic screen', () => {
    expect(formatMoney(-1250.5, 'ar', 2)).toMatch(/[\u200e\u200f\u061c]/);
    for (const mark of MARKS) {
      expect(readNumber(`${mark}-1,250.50${mark}`), mark.codePointAt(0)!.toString(16)).toBe('-1250.50');
      expect(readNumber(`${mark}12,5${mark}`), 'a mark does not make two readings one').toBeNull();
      expect(parseMoney(`${mark}1,250.00${mark} ر.س.${mark}`)).toBe(1250);
      expect(readAmount(`${mark}1,250 ر.س.${mark}`)).toBe(1250);
    }
  });

  it('is refused when it can be read two ways, or is no number', () => {
    for (const bad of [...TWO_WAYS, '', ' ', '-', '.', ',', '12.', '1e5', '1.2.3', '12abc', '--5', '5-'])
      expect(readNumber(bad), `"${bad}"`).toBeNull();
  });

  it('is refused by every form, never sent as another number', () => {
    for (const bad of TWO_WAYS) {
      expect(amountOf(bad), `invoice ${bad}`).toBe('invalid');
      expect(typedNumber(bad), `board ${bad}`).toBeUndefined();
      expect(readDealValue(bad), `deal value ${bad}`).toBeNull();
      expect(parseCreditLimit(bad), `credit limit ${bad}`).toBeNull();
      expect(numberIn(bad), `report figure ${bad}`).toBeUndefined();
      expect(readAmount(bad), `past work ${bad}`).toBeNull();
      expect(isScore(bad), `appraisal value ${bad}`).toBe(false);
      expect(isSetup(bad), `appraisal set-up ${bad}`).toBe(false);
    }
  });

  it('a KPI result of 12,5 is refused in words, and Arabic digits reach the database as plain ones', () => {
    const form = (value: string) => ({ ...emptyResult(null, '2026-11-05'), value });
    const problems = (v: string) => resultProblems(form(v), '2026-11-01', '2026-11-05', false);
    for (const bad of TWO_WAYS) expect(problems(bad), bad).toEqual(['value']);
    for (const [typed, sent] of [
      ['١٢٫٥', '12.5'],
      ['1,250', '1250'],
      ['-3', '-3'],
    ] as const) {
      expect(problems(typed), typed).toEqual([]);
      expect(resultValues(form(typed), null)?.value, typed).toBe(sent);
    }
  });
});

describe('V842 — a number in a file', () => {
  it('a tiny amount in a spreadsheet stays tiny', async () => {
    for (const [stored, shown, money] of [
      ['7.0000000000000007E-2', '0.07', 0.07],
      ['5.0000000000000001E-3', '0.005', 0.01],
      ['-7.0000000000000007E-2', '-0.07', -0.07],
      ['1.5E-5', '0.000015', 0],
      ['1234.5600000000001', '1234.56', 1234.56],
      ['12.5', '12.5', 12.5],
      ['3.00000000000003E+14', '300000000000003', 300000000000003],
      ['1.2345678901234E+19', '12345678901234000000', 12345678901234000000],
      ['12345678901234567', '12345678901234567', 12345678901234567],
    ] as const) {
      expect(plainNumber(stored), stored).toBe(shown);
      expect(parseMoney(shown), shown).toBe(money);
    }
    const sheet = '<row r="1"><c r="A1"><v>7.0000000000000007E-2</v></c></row>';
    expect(await readFile(workbook([{ name: 'S', xml: sheet }]))).toMatchObject({ sheets: [{ rows: [['0.07']] }] });
  });

  it('is read with either decimal mark where only one reading fits', () => {
    for (const [cell, money] of [
      ['7.0000000000000007E-2', 0.07],
      ['1250.5', 1250.5],
      ['1.250', 1.25],
      ['1,250.50', 1250.5],
      ['1.250,50', 1250.5],
      ['1.250.000', 1250000],
      ['1250,50', 1250.5],
      ['0,125', 0.13],
      ['SAR 1,250', 1250],
      ['١٬٢٥٠٫٥٠ ر.س', 1250.5],
      ['(1,250)', -1250],
      ['-SAR 500', -500],
      ['SAR -500', -500],
    ] as const)
      expect(parseMoney(cell), cell).toBe(money);
  });

  it('a transaction whose amount is written and cannot be read is held with its words; an empty one stays empty', () => {
    const header = ['RECEIPT REF.', 'INVOICE ISSUING', 'EXPENSE STATUS', 'AMOUNT (SAR)', 'CREATED AT', 'PRODUCT'];
    const row = (ref: string, amount: string) => [ref, '', 'Ready', amount, '2026-11-05', 'Hotels'];
    const { records, held } = normaliseFile('corporate_transaction_list', header, [
      row('990001', 'USD 1000'),
      row('990002', ''),
      row('990003', '1,250.50'),
    ]);
    expect(records.map((r) => [r.transaction_ref, r.amount])).toEqual([
      ['990002', null],
      ['990003', 1250.5],
    ]);
    expect(held.map((h) => [h.row_no, h.why])).toEqual([
      [2, { code: 'transaction_amount', values: { written: 'USD 1000' } }],
    ]);
  });

  it('is a problem of its row when it is not one number, never a guess', () => {
    for (const bad of [
      '5 of 7',
      '12-5',
      '1,2,3',
      '1.2.3',
      '12abc',
      '10%',
      'USD 500',
      '1250,500',
      '500-',
      '1,25,000',
      '12SAR50',
      '5ريال25',
    ])
      expect(parseMoney(bad), bad).toBeNull();
    expect(readAmount('12SAR50'), 'past work').toBeNull();
  });
});
