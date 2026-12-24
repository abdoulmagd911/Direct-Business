/**
 * Landing 91 (V548): a file of the whole company is split by organisation as the database says, each organisation's rows
 * go through its own import, and a row nobody can be named for is held with why. One organisation that is refused does
 * not stop the others. Every value is made up. Sabotages: tests/sabotage/landing-91-finance-once.mjs.
 */
import { describe, expect, it } from 'vitest';
import { confirmAll, planAll, routeRows, splitByOrganisation, totalsOf, type Ask } from '@/modules/imports';
import { wholeFile } from './whole-file';

const HEADER = ['Type', 'Invoice Reference #', 'Customer Name', 'Client ID #', 'Item Is Taxable', 'Invoice Create Date',
  'Invoice Status', 'Last Status At', 'Invoice Total']; // prettier-ignore
const row = (ref: string, client: string, total: string, status = 'Fully Paid') => [
  'invoice', ref, 'Made Up Co', client, '', '2026-10-05', status, '2026-10-06 10:00', total,
]; // prettier-ignore
const file = wholeFile('invoice_export', HEADER, [
  row('9900000001', '990571', '1000'),
  row('9900000002', '990572', '200'),
  row('9900000003', '990571', '50'),
  row('9900000004', '990599', '70'),
  row('9900000005', '', '80'),
  row('9900000006', '990572', '40', 'Cancelled'),
]);
const ONE = { id: 'one', name_en: 'TEST One Co', name_ar: 'جهة تجريبية' };
const TWO = { id: 'two', name_en: 'TEST Two Co', name_ar: 'جهة ثانية' };
const place = (row_no: number, partner_id: string | null, why: string | null = null) => ({ row_no, partner_id, why });
const ANSWER = {
  organisations: [ONE, TWO],
  rows: [place(2, 'one'), place(3, 'two'), place(4, 'one'), place(5, null, 'client_unknown'), place(6, null, 'nobody'),
    place(7, 'two')], // prettier-ignore
};
const split = () => splitByOrganisation(file.records, file.held, ANSWER)!;
const db =
  (
    over: Record<string, (a: Record<string, unknown>) => unknown> = {},
    calls: [string, Record<string, unknown>][] = [],
  ): Ask =>
  async (name, args) => {
    calls.push([name, args]);
    if (over[name]) return over[name](args);
    if (name === 'import_ledger') return { records: [] };
    if (name === 'finance_import_rule_check') return { excluded: false, numbers: [] };
    if (name === 'import_batch_start') return { id: `batch-${String(args.p_partner)}` };
    return [];
  };

describe('whose each row is', () => {
  it('asks by client number and by number, and says which rows do not count', () => {
    const asked = routeRows(file.records, file.held);
    expect(asked[0]).toEqual({
      row_no: 2,
      client_id: '990571',
      transaction_ref: null,
      invoice_ref: '9900000001',
      customer: 'Made Up Co',
    });
    expect(asked.at(-1)).toMatchObject({ row_no: 7, invoice_ref: '9900000006', only_stored: true });
  });

  it('gives each organisation its rows, and holds the rest with why', () => {
    const s = split();
    expect(s.parts.map((p) => [p.organisation.id, p.records.map((r) => r.invoice_ref), p.held.length])).toEqual([
      ['one', ['9900000001', '9900000003'], 0],
      ['two', ['9900000002'], 1],
    ]);
    expect(s.unplaced.map((h) => [h.row_no, h.why])).toEqual([
      [5, { code: 'org_client_unknown', values: { client: '990599' } }],
      [6, { code: 'org_nobody' }],
    ]);
  });

  it('says when the file gives one invoice to two organisations, and imports neither', () => {
    const two = wholeFile('invoice_export', HEADER, [
      row('9900000007', '990571', '100'),
      row('9900000007', '990572', '200'),
      row('9900000008', '990571', '100', 'Cancelled'),
      row('9900000008', '990572', '100', 'Cancelled'),
      row('9900000009', '990571', '100'),
      row('9900000009', '990571', '100'),
    ]);
    const asked = routeRows(two.records, two.held);
    expect(asked.map((r) => [r.row_no, r.client_ids])).toEqual([
      [2, ['990571', '990572']],
      [6, undefined],
      [4, ['990571', '990572']],
    ]);
    const s = splitByOrganisation(two.records, two.held, {
      organisations: [ONE],
      rows: [place(2, null, 'clients'), place(6, 'one'), place(4, null, 'clients')],
    })!;
    const why = { code: 'org_clients', values: { client: '990571, 990572' } };
    expect(s.unplaced.map((h) => [h.row_no, h.why])).toEqual([
      [2, why],
      [4, why],
    ]);
    expect(s.parts.map((p) => p.records.map((r) => r.invoice_ref))).toEqual([['9900000009']]);
  });

  it('never leaves a row out quietly: an answer that misses one is a failed read', () => {
    expect(splitByOrganisation(file.records, file.held, { ...ANSWER, rows: ANSWER.rows.slice(1) })).toBeNull();
    expect(splitByOrganisation(file.records, file.held, null)).toBeNull();
  });
});

describe('each organisation goes through its own import', () => {
  it('reads what it has, and says its revenue and what stops counting', async () => {
    const stored = { invoice_ref: '9900000006', kind: 'invoice', amount_sar: 40, revenue_sar: 40, fully_paid: true,
      status_text: 'Fully Paid', record_date: '2026-10-05' }; // prettier-ignore
    const plans = await planAll(
      db({ import_ledger: (a) => ({ records: a.p_partner === 'two' ? [stored] : [] }) }),
      split(),
    );
    expect(plans.map((p) => [p.organisation.id, p.revenue])).toEqual([
      ['one', 1050],
      ['two', 200],
    ]);
    expect(totalsOf(plans).leaving).toEqual({ count: 1, amount: 40 });
  });

  it('holds a row another organisation has, as its own import does', async () => {
    const plans = await planAll(
      db({
        import_elsewhere: (a) =>
          a.p_partner === 'two' ? [{ row_no: 3, name_en: 'TEST Three Co', name_ar: null }] : [],
      }),
      split(),
    );
    expect(plans[1]!.records).toEqual([]);
    expect(plans[1]!.revenue).toBe(0);
    expect(plans[1]!.preview.problems.map((h) => h.why?.code)).toContain('stored_elsewhere');
  });

  it('is never planned by guess: a read that is not an answer fails', async () => {
    await expect(planAll(db({ import_elsewhere: () => null }), split())).rejects.toThrow('import_elsewhere');
    await expect(planAll(db({ finance_import_rule_check: () => null }), split())).rejects.toThrow();
  });

  it('goes on past one that is refused, and says which', async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const plans = await planAll(db(), split());
    const kept: string[] = [];
    const out = await confirmAll(
      db({ import_apply: (a) => { if (a.p_batch === 'batch-one') throw new Error('refused'); return {}; } }, calls), // prettier-ignore
      plans,
      { signature: 'invoice_export', name: 'made-up.csv' },
      { started: async (b) => void kept.push(b) },
    );
    expect(out.done).toEqual(['two']);
    expect(out.failed.map((f) => f.organisation.id)).toEqual(['one']);
    expect(kept, 'the file is stored once').toEqual(['batch-one']);
    const sent = calls.filter(([n]) => n === 'import_apply').map(([, a]) => (a.p_rows as unknown[]).length);
    expect(sent, 'the cancelled one travels too').toEqual([2, 2]);
  });
});
