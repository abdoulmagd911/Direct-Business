/**
 * Landing 87 (V541): the newest status of a stored invoice decides whether it counts. A file that says a paid, stored
 * invoice is now cancelled is written over it, with the riyals that stop counting said before Confirm; the same row is
 * still held when the invoice was never stored. An older file never puts its older status back. Every value is made up.
 * Sabotages: tests/sabotage/landing-87-finance-import.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  buildPreview,
  existingFromImportLedger,
  mergedRecord,
  parseStamp,
  statusOlder,
  toApplyPayload,
  type ExistingRecord,
} from '@/modules/imports';
import { wholeFile } from './whole-file';

const HEADER = [
  'Type',
  'Invoice Reference #',
  'Customer Name',
  'Item Is Taxable',
  'Invoice Number',
  'Invoice Create Date',
  'Invoice Status',
  'Last Status At',
  'Invoice Total',
];
const row = (ref: string, status: string, at: string, total = '1000') => [
  'invoice',
  ref,
  'Made Up Co',
  '',
  '',
  '2026-10-05',
  status,
  at,
  total,
];
const read = (...rows: string[][]) => wholeFile('invoice_export', HEADER, rows);
const stored = (...rows: string[][]): ExistingRecord[] => read(...rows).records.map((r) => mergedRecord(null, r));
const paid = row('9900000001', 'Fully Paid', '2026-10-06 10:00');

describe('an invoice cancelled after it was paid', () => {
  it.each(['Cancelled', 'Void', 'Partially Paid', 'Unpaid', 'Draft'])('stops counting when it is now %s', (status) => {
    const file = read(row('9900000001', status, '2026-11-02 09:00'));
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.leaving).toEqual({ count: 1, amount: 1000 });
    expect(preview.counts.excluded).toBe(0);
    expect(preview.problems).toEqual([]);
    expect(preview.rows[0]!.whys[0]).toEqual({ code: 'stops_counting', values: { status, amount: 1000 } });
    const sent = toApplyPayload(preview, file.records, {});
    expect(sent.held).toEqual([]);
    expect(sent.rows).toEqual([
      expect.objectContaining({
        invoice_ref: '9900000001',
        fully_paid: false,
        status_text: status,
        status_at: '2026-11-02T09:00:00+03:00',
        // an unpaid one is a row of its own, for Owed (V597); the rest only go over what is stored
        ...(status === 'Unpaid' ? {} : { only_stored: true, reason: `Not fully paid (${status}): not counted` }),
      }),
    ]);
  });

  it('stops counting even when the file no longer says its amount or its day', () => {
    const cancelled = row('9900000001', 'Cancelled', '2026-11-02', '');
    cancelled[5] = '';
    const file = read(cancelled);
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.leaving).toEqual({ count: 1, amount: 1000 });
    expect(preview.rows[0]!.values).toMatchObject({ amount: 1000, record_date: '2026-10-05', fully_paid: false });
  });

  it('takes every transaction that carries its number out, and says the sum', () => {
    const one = stored(paid)[0]!;
    const group = [
      { ...one, transaction_ref: 'TX-A', amount: 600 },
      { ...one, transaction_ref: 'TX-B', amount: 400, wallet_topup: 50 },
      { ...one, transaction_ref: 'TX-C', invoice_ref: '9900000002', amount: 70 },
    ];
    const file = read(row('9900000001', 'Cancelled', '2026-11-02'));
    expect(buildPreview(group, file.records, file.held).leaving).toEqual({ count: 1, amount: 950 });
  });

  it('is held when the invoice was never stored, and its status travels so an older file is told (V546)', () => {
    const file = read(row('9900000009', 'Cancelled', '2026-11-02'));
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.counts.excluded).toBe(1);
    const sent = toApplyPayload(preview, file.records, {});
    expect(sent.held).toEqual([]);
    expect(sent.rows).toEqual([
      {
        row_no: 2,
        kind: 'invoice',
        invoice_ref: '9900000009',
        status_text: 'Cancelled',
        status_at: '2026-11-02T00:00:00+03:00',
        fully_paid: false,
        only_stored: true,
        reason: 'Not fully paid (Cancelled): not counted',
      },
    ]);
  });

  it('is held as before when the invoice was never stored and the file gives no time, and nothing of it is sent', () => {
    const file = read(row('9900000009', 'Cancelled', ''));
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.counts.excluded).toBe(1);
    expect(preview.leaving.count).toBe(0);
    const sent = toApplyPayload(preview, file.records, {});
    expect(sent.rows).toEqual([]);
    expect(sent.held).toEqual([
      {
        row_no: 2,
        reason: 'Not fully paid (Cancelled): not counted',
        why: { code: 'not_paid', values: { status: 'Cancelled' } },
      },
    ]);
  });

  it('keeps holding a status nobody has named, and leaves the stored one alone', () => {
    const file = read(row('9900000001', 'Mystery Status', '2026-11-02'));
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.counts.excluded).toBe(1);
    expect(preview.leaving.count).toBe(0);
  });
});

describe('an older file never overwrites a newer one', () => {
  it('leaves a paid invoice paid when the file read is from before it was paid', () => {
    const file = read(row('9900000001', 'Waiting', '2026-10-05 08:00', '900'));
    const preview = buildPreview(stored(paid), file.records, file.held);
    expect(preview.leaving.count).toBe(0);
    expect(preview.counts.unchanged).toBe(1);
    expect(preview.rows[0]!.whys).toEqual([{ code: 'older_status' }]);
    expect(preview.rows[0]!.values).toMatchObject({ status_text: 'Fully Paid', fully_paid: true, amount: 1000 });
  });

  it('leaves a cancelled invoice cancelled when an older paid copy is read again', () => {
    const cancelled = {
      ...stored(paid)[0]!,
      status_text: 'Cancelled',
      fully_paid: false,
      status_at: '2026-11-02T06:00:00+00:00',
    };
    const file = read(paid);
    const preview = buildPreview([cancelled], file.records, file.held);
    expect(preview.rows[0]!.values).toMatchObject({ status_text: 'Cancelled', fully_paid: false });
  });

  it('counts it again when a newer file says it is paid', () => {
    const cancelled = {
      ...stored(paid)[0]!,
      status_text: 'Cancelled',
      fully_paid: false,
      status_at: '2026-11-02T06:00:00+00:00',
    };
    const file = read(row('9900000001', 'Fully Paid', '2026-11-03'));
    expect(buildPreview([cancelled], file.records, file.held).rows[0]!.values).toMatchObject({ fully_paid: true });
  });

  it('reads the time of a status, and a day with no time as some time that day', () => {
    expect(parseStamp('2026-10-06 10:05')).toBe('2026-10-06T10:05:00+03:00');
    expect(parseStamp('06/10/2026 02:05:09 PM')).toBe('2026-10-06T14:05:09+03:00');
    expect(parseStamp('2026-10-06')).toBe('2026-10-06T00:00:00+03:00');
    expect(parseStamp('soon')).toBeNull();
    expect(statusOlder('2026-10-06T00:00:00+03:00', '2026-10-06T10:05:00+03:00')).toBe(false);
    expect(statusOlder('2026-10-05T00:00:00+03:00', '2026-10-06T10:05:00+03:00')).toBe(true);
    expect(statusOlder(null, '2026-10-06T10:05:00+03:00')).toBe(false);
    expect(statusOlder('2026-10-05T00:00:00+03:00', null)).toBe(false);
  });

  it('is told the time of the stored status by the database', () => {
    expect(
      existingFromImportLedger({ records: [{ invoice_ref: '1', status_at: '2026-10-06T07:00:00+00:00' }] })[0]!
        .status_at,
    ).toBe('2026-10-06T07:00:00+00:00');
  });
});

describe('a file with no "Last Status At"', () => {
  const plain = (...rows: string[][]) =>
    wholeFile(
      'invoice_export',
      HEADER.filter((h) => h !== 'Last Status At'),
      rows.map((r) => r.filter((_, i) => i !== 7)),
    );
  const cancelled = { ...stored(paid)[0]!, fully_paid: false, status_text: 'Cancelled' };

  it('is counted when it does not say its time and the stored one is known', () => {
    const file = plain(paid);
    expect(file.fileProblem ?? null).toBeNull();
    expect(buildPreview([cancelled], file.records, file.held).undated).toEqual({ count: 1, flips: 1 });
    expect(buildPreview(stored(paid), file.records, file.held).undated).toEqual({ count: 1, flips: 0 });
    const gone = plain(row('9900000001', 'Cancelled', ''));
    expect(buildPreview(stored(paid), gone.records, gone.held).undated).toEqual({ count: 1, flips: 1 });
  });

  it('is nothing to warn about for a new invoice, or when the file says its time', () => {
    const file = plain(paid);
    expect(buildPreview([], file.records, file.held).undated).toEqual({ count: 0, flips: 0 });
    const dated = read(paid);
    expect(buildPreview([cancelled], dated.records, dated.held).undated.count).toBe(0);
  });
});

describe('an invoice stored on its own row and on its transaction', () => {
  it('says the riyals of the transaction, the one that counts', () => {
    const own = stored(paid)[0]!;
    const carrier = { ...own, transaction_ref: 'TEST-T1', amount: 400 };
    const file = read(row('9900000001', 'Cancelled', '2026-11-02 09:00'));
    expect(buildPreview([own, carrier], file.records, file.held).leaving).toEqual({ count: 1, amount: 400 });
  });
});
