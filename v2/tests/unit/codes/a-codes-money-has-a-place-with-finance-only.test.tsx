// @vitest-environment jsdom
/**
 * V843: a code's revenue (what it collected), cost and profit are read with Finance. Without it the database leaves them
 * out, and the page and its file show no place for them: no card, no column, no order by it. With it all stands as before.
 * Every value is made up. Sabotage: tests/sabotage/figures-follow-their-page.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { CodeDetail, CodeRow, CompanyCodeRow } from '../../../src/modules/codes/types';
import { codesSheet } from '../../../src/modules/codes/export';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const { CodesScreen } = await import('../../../src/modules/codes/screens/CodesScreen');

const rowOf = (collected: number | null): CodeRow => ({
  id: 'a',
  code: 'MADEUP10',
  valid_from: null,
  valid_to: null,
  state: 'active',
  total_discount: 120,
  total_collected: collected,
  units: 1,
});
const detailOf = (money: boolean): CodeDetail => ({
  id: 'a',
  code: 'MADEUP10',
  valid_from: null,
  valid_to: null,
  state: 'active',
  fee_percent: 10,
  totals: {
    total_discount: 120,
    total_collected: money ? 900 : null,
    total_cost: money ? 600 : null,
    total_profit: money ? 300 : null,
    units: 1,
  },
  ledger: [
    {
      use_id: 'u',
      invoice_id: 'inv',
      ref: '7001',
      created_on: '2026-11-01',
      status_word: null,
      discount_sar: 120,
      source: 'manual',
      direct_url: null,
      counted: true,
      revenue: money ? 900 : null,
      cost: money ? 600 : null,
      profit: money ? 300 : null,
      excluded_reason: null,
    },
  ],
  attributions: [],
});
const companyOf = (money: boolean): CompanyCodeRow => ({
  partner_id: 'p-1',
  partner_name: 'Made-up Travel',
  codes: 1,
  total_discount: 120,
  total_collected: money ? 900 : null,
  total_profit: money ? 300 : null,
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const draw = async (money: boolean, open: boolean) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <CodesScreen
          rows={[rowOf(money ? 900 : null)]}
          detail={open ? detailOf(money) : null}
          companyRows={[companyOf(money)]}
          partners={[]}
          full={false}
          selectedId={open ? 'a' : null}
          listFailed={false}
          detailFailed={false}
          companiesFailed={false}
          files={[]}
          filesFailed={false}
          financeOpen={money}
          moneyOpen={money}
        />
      </NextIntlClientProvider>,
    );
  });
};
const words = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent?.trim());
const p = en.pages.codes;

describe('a code’s money has a place with Finance only', () => {
  it('the list and the companies view have no column for it without Finance', async () => {
    await draw(false, false);
    expect(words('[data-codes-list] th')).toEqual([
      p.columns.code,
      p.columns.partner,
      p.columns.totalDiscount,
      p.detail.invoices,
      p.columns.state,
    ]);
    expect(words('[data-codes-partners] th')).toEqual([p.columns.partner, p.partners.codes, p.columns.totalDiscount]);
    expect(document.querySelectorAll('[data-code-row] td')).toHaveLength(5);
    expect(document.querySelectorAll('[data-codes-partner-row] td')).toHaveLength(3);
  });

  it('a code’s page has no card and no column for it without Finance', async () => {
    await draw(false, true);
    const totals = document.querySelector('[data-code-totals]')!;
    expect(totals.children).toHaveLength(2);
    expect(totals.textContent).toContain(p.columns.totalDiscount);
    expect(totals.textContent).not.toContain(p.columns.totalCollected);
    const head = words('[data-code-ledger] th');
    for (const w of [p.detail.revenue, p.detail.cost, p.detail.profit]) expect(head).not.toContain(w);
    expect(document.querySelectorAll('[data-code-use] td')).toHaveLength(head.length);
  });

  it('a reader of Finance has every card and column', async () => {
    await draw(true, true);
    expect(document.querySelector('[data-code-totals]')!.children).toHaveLength(5);
    const head = words('[data-code-ledger] th');
    for (const w of [p.detail.revenue, p.detail.cost, p.detail.profit]) expect(head).toContain(w);
    expect(document.querySelectorAll('[data-code-use] td')).toHaveLength(head.length);
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
    await draw(true, false);
    expect(words('[data-codes-list] th')).toContain(p.columns.totalCollected);
    expect(words('[data-codes-partners] th')).toContain(p.detail.profit);
  });

  it('the file has a column for what was collected with Finance only', () => {
    const w = { head: (k: string) => k, date: () => '', pick: (a: unknown) => a ?? '', t: (k: string) => k };
    const heads = (money: boolean) => JSON.stringify(codesSheet(w as never, [rowOf(null)], money));
    expect(heads(true)).toContain('totalCollected');
    expect(heads(false)).not.toContain('totalCollected');
    expect(heads(false)).toContain('totalDiscount');
  });
});
