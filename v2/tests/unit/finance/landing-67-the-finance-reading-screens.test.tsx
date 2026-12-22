// @vitest-environment jsdom
/**
 * Landing 67 — the Finance reading screens (the fix plan of 2 Dec 2026: A6, A7, A8, A9 and the spaces).
 *   A6  the Ledger's Client ID filter: Apply keeps the Ledger tab in the address (it used to drop it), and text with
 *       no digit in it is said under the box and is not applied (it used to answer everything, as if nothing had been
 *       typed); Clear keeps the tab too.
 *   A7  "Is it counted?" asks for the Ledger's own view: with a filter set it reads the filtered table with the same
 *       filters and says so beside its title; with none it reads the table it always read.
 *   A8  the Ledger's table by partner is headed "Income by partner".
 *   Spaces: a card's title and where its figures are read from, a figure and its unit, the dash and its words are
 *       apart as text, not only by a margin.
 * Every value is made up. Sabotage: tests/sabotage/landing-67.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { clientIdIsNumber, ledgerIsFiltered } from '../../../src/modules/finance/ledger';
import type { PeriodAsk } from '../../../src/modules/finance/period';
import { CountedTableView } from '../../../src/modules/finance/screens/CountedTable';
import { FinanceCard } from '../../../src/modules/finance/screens/parts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { rpcMock, pushMock } = vi.hoisted(() => ({ rpcMock: vi.fn(), pushMock: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: () => {} }) }));
vi.mock('@/core/db/rpc', () => ({ rpc: rpcMock }));
// the Finance reads go through the browser's database client (use-reads.ts): the same mock answers them
vi.mock('@/core/db/client', () => ({
  browserDb: () => ({
    rpc: (fn: string, args: unknown) => Promise.resolve(rpcMock(fn, args)).then((data) => ({ data, error: null })),
  }),
}));
// the saved views bar is the shell's own (it asks who is signed in): not what is tested here
vi.mock('@/ui/SavedViewsBar', () => ({ SavedViewsBar: () => null }));

const { FinanceLedgerSection } = await import('../../../src/modules/finance/screens/FinanceLedgerSection');

const ask: PeriodAsk = { key: 'ytd', from: '2026-01-01', to: '2026-12-22' } as PeriodAsk;
const EMPTY_LEDGER = {
  from: ask.from,
  to: ask.to,
  totals: { units: 0, revenue: 0, cost: null, profit: null, without_cost: 0, received: 0, remaining: 0 },
  companies: [],
  by_company: [],
  invoices: [],
  rows: [],
  promo_rows: [],
  not_yet_counted: [],
};
const COUNTED = { from: ask.from, to: ask.to, months: [], years: [] };
// the filtered view's own answer: one month, 512 counted — a figure only that read can put on the screen
const zero = {
  counted_units: 1,
  counted_revenue: 512,
  not_counted_units: 0,
  not_counted_revenue: 0,
  excluded_units: 0,
  excluded_revenue: 0,
  not_paid_units: 0,
  not_paid_revenue: 0,
  promo_pool_units: 0,
  promo_pool_revenue: 0,
};
const COUNTED_VIEW = {
  from: ask.from,
  to: ask.to,
  months: [{ month_on: '2026-12-01', ...zero }],
  years: [{ year: 2026, ...zero }],
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  rpcMock.mockReset();
  pushMock.mockReset();
});
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const open = async (initial: Record<string, string> = {}, period: PeriodAsk = ask) => {
  rpcMock.mockImplementation(async (fn: string) =>
    fn === 'finance_unified_ledger'
      ? EMPTY_LEDGER
      : fn === 'finance_counted_by_month_filtered'
        ? COUNTED_VIEW
        : fn === 'finance_counted_by_month'
          ? COUNTED
          : fn === 'saved_views'
            ? []
            : null,
  );
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <FinanceLedgerSection ask={period} initial={initial} view="" full ready />
      </NextIntlClientProvider>,
    );
  });
  // the page asks its reads a few at a time (use-reads.ts): wait until the table under the ledger has been asked
  for (let i = 0; i < 40 && !rpcMock.mock.calls.some(([fn]) => String(fn).startsWith('finance_counted_by_month')); i++)
    await settle();
  await settle();
};
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const type = async (el: HTMLInputElement, value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const press = async (el: Element | null) => {
  await act(async () => {
    (el as HTMLElement).click();
  });
  await settle();
};
const pushed = () => new URL(String(pushMock.mock.calls.at(-1)?.[0] ?? ''), 'http://x');

describe('A6 — the Client ID filter', () => {
  it('a Client ID is a number: an empty box is no filter, text with no digit is not one', () => {
    expect(clientIdIsNumber('')).toBe(true);
    expect(clientIdIsNumber('   ')).toBe(true);
    expect(clientIdIsNumber('990671')).toBe(true);
    expect(clientIdIsNumber('ID 990671')).toBe(true);
    expect(clientIdIsNumber('abc')).toBe(false);
    expect(clientIdIsNumber('000'), 'only zeros names no client').toBe(false);
  });

  it('Apply sends the Client ID and keeps the Ledger tab in the address', async () => {
    await open();
    await type(q('[data-finance-filter-client]') as HTMLInputElement, '990671');
    await press(q('[data-finance-filter-apply]'));
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushed().pathname).toBe('/finance');
    expect(pushed().searchParams.get('client')).toBe('990671');
    expect(pushed().searchParams.get('tab'), 'the address still names the Ledger tab').toBe('ledger');
    expect(pushed().searchParams.get('period'), 'and the period chosen').toBe('ytd');
  });

  it('text with no digit is said under the box and is not applied', async () => {
    await open();
    await type(q('[data-finance-filter-client]') as HTMLInputElement, 'abc');
    await press(q('[data-finance-filter-apply]'));
    expect(pushMock, 'nothing is applied').not.toHaveBeenCalled();
    expect(q('[data-finance-filter-client-problem]')!.textContent).toBe('A Client ID is a number');
    expect(q('[data-finance-filter-client]')!.getAttribute('aria-invalid')).toBe('true');
    // typing again takes the words away
    await type(q('[data-finance-filter-client]') as HTMLInputElement, '990671');
    expect(q('[data-finance-filter-client-problem]')).toBeNull();
  });

  it('Clear empties the boxes and keeps the Ledger tab', async () => {
    await open({ clientId: '990671' });
    await press(q('[data-finance-filter-clear]'));
    expect(pushed().searchParams.get('client')).toBeNull();
    expect(pushed().searchParams.get('tab')).toBe('ledger');
  });

  it('both catalogs say it in words', () => {
    expect(en.finance.ledger.clientIdNotNumber).toBe('A Client ID is a number');
    expect(ar.finance.ledger.clientIdNotNumber.length).toBeGreaterThan(0);
    expect(en.errors.finance.client_id_not_a_number).toContain('{detail}');
  });
});

describe('A7 — "Is it counted?" is for the ledger’s own view', () => {
  const countedCalls = () => rpcMock.mock.calls.filter(([fn]) => String(fn).startsWith('finance_counted_by_month'));
  it('a filter narrows the view; no filter does not', () => {
    expect(ledgerIsFiltered({})).toBe(false);
    expect(ledgerIsFiltered({ clientId: '990671' })).toBe(true);
    expect(ledgerIsFiltered({ partner: 'p-1' })).toBe(true);
  });

  it('with no filter it reads the table it always read, once', async () => {
    // a period no other test here has asked for: an answer already kept for a period is not asked for twice
    const other = { key: 'custom', from: '2026-03-01', to: '2026-03-31' } as PeriodAsk;
    await open({}, other);
    expect(countedCalls().map(([fn, args]) => [fn, args])).toEqual([
      ['finance_counted_by_month', { p_from: other.from, p_to: other.to }],
    ]);
    expect(q('[data-counted-table]')!.hasAttribute('data-counted-filtered')).toBe(false);
  });

  it('under a filter it reads the filtered table with the ledger’s own filters, and says so', async () => {
    await open({ clientId: '990671', kind: 'transaction' });
    expect(countedCalls().map(([fn, args]) => [fn, args])).toEqual([
      [
        'finance_counted_by_month_filtered',
        { p_from: ask.from, p_to: ask.to, p_client_id: '990671', p_kind: 'transaction' },
      ],
    ]);
    const ledgerArgs = rpcMock.mock.calls.find(([fn]) => fn === 'finance_unified_ledger')![1];
    expect(countedCalls()[0]![1], 'the very filters the ledger was asked with').toEqual(ledgerArgs);
    expect(q('[data-counted-table]')!.hasAttribute('data-counted-filtered')).toBe(true);
    expect(q('[data-counted-table]')!.textContent).toContain('Same filters as the ledger');
    expect(q('[data-counted-table]')!.textContent, 'and it shows that read’s own figures').toContain('512');
  });
});

describe('A8 and the spaces', () => {
  it('the table by partner is headed Income by partner; the word the app never says is gone', () => {
    expect(en.finance.ledger.byCompany).toBe('Income by partner');
    expect(JSON.stringify(en.finance)).not.toMatch(/\bcompan(y|ies)\b/i);
  });

  it('a card’s title and its source are apart as text, not only by a margin', () => {
    const out = renderToStaticMarkup(
      <FinanceCard id="made-up" title="Ledger" source="Unified ledger">
        <p>—</p>
      </FinanceCard>,
    );
    const heading = out.slice(out.indexOf('<h2'), out.indexOf('</h2>')).replace(/<[^>]+>/g, '');
    expect(heading).toBe('Ledger · Unified ledger');
  });

  it('the counted card says which view it is for', () => {
    const view = (filtered: boolean) =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
          <CountedTableView
            data={{ from: '', to: '', months: [], years: [] }}
            loading={false}
            failed={false}
            onRetry={() => {}}
            filtered={filtered}
          />
        </NextIntlClientProvider>,
      ).replace(/<[^>]+>/g, '');
    expect(view(true)).toContain('Is it counted? · Same filters as the ledger');
    expect(view(false)).toContain('Is it counted? · Unified ledger');
  });
});
