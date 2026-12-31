// V833: an Excel file keeps a time as a number of days. The expense lines sent to be stored carry it as a person reads it,
// the same words the CSV file has, so one expense read from both is one.
import { describe, expect, it } from 'vitest';
import { normaliseFile } from '@/modules/imports/normalise';

const HEADER = [
  'Invoice#',
  'Amount (SAR)',
  'Expense Type',
  'Status',
  'Approval/Rejection Date',
  'Created At',
  'Submission Date',
];
const read = (...times: [string, string, string]) =>
  normaliseFile('transaction_expense_export', HEADER, [['TEST-T1', '100', 'Hotel', 'Approved', ...times]]).records[0]!
    .lines[0];

describe('the times of an expense', () => {
  it('are the same from an Excel file and from a CSV', () => {
    const csv = read('2026-07-06 10:00:27', '2026-07-05 08:00:12', '2026-07-05');
    expect(csv).toMatchObject({
      approved_at: '2026-07-06 10:00:27',
      created_at: '2026-07-05 08:00:12',
      submitted_at: '2026-07-05',
    });
    expect(read('46209.41697916667', '46208.33347222222', '46208')).toEqual(csv);
  });

  it('stay as they are written when they are text', () => {
    expect(read('06/07/2026 10:00', '', 'soon')).toMatchObject({
      approved_at: '06/07/2026 10:00',
      created_at: '',
      submitted_at: 'soon',
    });
  });
});
