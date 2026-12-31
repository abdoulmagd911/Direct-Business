/**
 * Landing 87 (V542): a row whose invoice or transaction number another organisation already has is held in the preview,
 * naming that organisation, so one sale is never stored and counted twice. The database decides which rows; an answer
 * that is not one is a failed read, never "nothing found". Every value is made up.
 * Sabotages: tests/sabotage/landing-87-finance-import.mjs.
 */
import { describe, expect, it } from 'vitest';
import { applyElsewhere, buildPreview, elsewhereOf, elsewhereRows, toApplyPayload, whyOf } from '@/modules/imports';
import { wholeFile } from './whole-file';

const HEADER = [
  'Type',
  'Invoice Reference #',
  'Customer Name',
  'Item Is Taxable',
  'Invoice Create Date',
  'Invoice Status',
  'Invoice Total',
];
const line = (ref: string) => ['invoice', ref, 'Made Up Co', '', '2026-10-05', 'Fully Paid', '1000'];
const file = wholeFile('invoice_export', HEADER, [line('9900000001'), line('9900000002')]);

describe('one invoice under one organisation', () => {
  it('asks about every row by its two numbers', () => {
    expect(elsewhereRows(file.records)).toEqual([
      { row_no: 2, kind: 'invoice', transaction_ref: null, invoice_ref: '9900000001', status_at: null },
      { row_no: 3, kind: 'invoice', transaction_ref: null, invoice_ref: '9900000002', status_at: null },
    ]);
  });

  it('holds the row another organisation has, names it, and sends only the other one', () => {
    const found = elsewhereOf([{ row_no: 2, number: '9900000001', name_en: 'Made Up Co', name_ar: 'شركة تجريبية' }])!;
    const { records, held } = applyElsewhere(file.records, file.held, found);
    const preview = buildPreview([], records, held);
    expect(preview.counts).toMatchObject({ excluded: 1, needs_linking: 1 });
    expect(preview.rows[0]).toMatchObject({
      row_no: 2,
      outcome: 'excluded',
      reasons: ['Already stored under Made Up Co: held, so it is not counted twice'],
      whys: [{ code: 'stored_elsewhere', values: { organisation: 'Made Up Co', organisation_ar: 'شركة تجريبية' } }],
    });
    const sent = toApplyPayload(preview, records, {});
    expect(sent.rows.map((r) => r.invoice_ref)).toEqual(['9900000002']);
    expect(sent.held).toHaveLength(1);
  });

  it('says when the invoice was recorded with no organisation yet', () => {
    const { held } = applyElsewhere(file.records, [], elsewhereOf([{ row_no: 3, name_en: null, name_ar: null }])!);
    expect(held[0]!.why).toEqual({ code: 'stored_no_organisation' });
  });

  it('holds an invoice a newer file already said is cancelled, with that status (V546)', () => {
    const found = elsewhereOf([{ row_no: 2, number: '9900000001', newer_status: 'Cancelled' }])!;
    const { records, held } = applyElsewhere(file.records, file.held, found);
    expect(held).toEqual([
      {
        row_no: 2,
        reason: 'A newer file already said Cancelled: not counted',
        why: { code: 'newer_status', values: { status: 'Cancelled' } },
      },
    ]);
    expect(records.map((r) => r.invoice_ref)).toEqual(['9900000002']);
    expect(whyOf(held[0]!.reason)).toEqual(held[0]!.why);
  });

  it('sends the number of a billing invoice it held, so Checks can name the sale recorded under it (V810)', () => {
    const marked = wholeFile(
      'invoice_export',
      [...HEADER, 'Invoice Number', 'Sale Branch'],
      [
        [...line('9900000001'), 'DPIN-T-1', ''],
        [...line('9900000002'), '', 'TEST Branch'],
      ],
    );
    const found = elsewhereOf([2, 3].map((row_no) => ({ row_no, name_en: null, name_ar: null })))!;
    const { records, held } = applyElsewhere(marked.records, marked.held, found);
    const sent = toApplyPayload(buildPreview([], records, held), records, {});
    expect(sent.held.map((h) => h.billing_number)).toEqual(['9900000001', undefined]);
  });

  it('reads the sentence the database writes back into the same reason', () => {
    expect(whyOf('Already stored under Made Up Co: held, so it is not counted twice')).toEqual({
      code: 'stored_elsewhere',
      values: { organisation: 'Made Up Co' },
    });
    expect(whyOf('Already recorded with no organisation yet: held, so it is not counted twice')).toEqual({
      code: 'stored_no_organisation',
    });
  });

  it('never takes a failed read for nothing found', () => {
    expect(elsewhereOf(null)).toBeNull();
    expect(elsewhereOf([{ name_en: 'Made Up Co' }])).toBeNull();
    expect(elsewhereOf([])).toEqual([]);
  });
});
