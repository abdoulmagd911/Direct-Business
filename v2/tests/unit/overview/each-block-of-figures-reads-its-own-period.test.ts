/**
 * V890 — the Overview's Finance block and its department figures each ask for the period their arrangement keeps, and
 * for the one they always showed where none was chosen. Every value is made up. Sabotage: tests/sabotage/overview-periods.mjs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const asked: [string, unknown][] = [];
vi.mock('server-only', () => ({}));
vi.mock('@/core/db/server-rpc', () => ({
  serverRpc: vi.fn(async (fn: string, args: unknown) => {
    asked.push([fn, args]);
    return {};
  }),
}));

import { readBlocks } from '../../../src/modules/overview/read';
import type { Block } from '../../../src/modules/overview/types';

const TODAY = '2026-11-25';
const at = { view: 'team', year: 2026, quarter: 4, appraisal: 2026 } as const;
const block = (kind: string, period?: Block['period']): Block => ({
  kind,
  name_en: null,
  name_ar: null,
  width: 'half',
  rows: 5,
  shown: true,
  version: null,
  ...(period === undefined ? {} : { period }),
});

describe('the period of a block of figures (V890)', () => {
  beforeEach(() => void (asked.length = 0));

  it('is this month for Finance and this year for the department figures where nobody chose one', async () => {
    await readBlocks([block('finance'), block('figures')], at, TODAY);
    expect(asked).toEqual([
      ['finance_period', { p_from: '2026-11-01', p_to: TODAY }],
      ['overview', { p_period: 'ytd' }],
    ]);
  });

  it('is the one chosen for each block, up to today', async () => {
    await readBlocks([block('finance', 'qtd'), block('figures', 'mtd'), block('finance', 'ytd')], at, TODAY);
    expect(asked).toEqual([
      ['finance_period', { p_from: '2026-10-01', p_to: TODAY }],
      ['overview', { p_period: 'mtd' }],
      ['finance_period', { p_from: '2026-01-01', p_to: TODAY }],
    ]);
  });
});
