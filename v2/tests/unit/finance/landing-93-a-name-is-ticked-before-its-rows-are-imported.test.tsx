// @vitest-environment jsdom
/**
 * Landing 93 (V598), on the screen: a file with no client number lists each customer's name beside the organisation it looks
 * like. Nothing is ticked at first and nothing can be confirmed; a tick and "Use the ticked names" places those rows. The
 * self-check says a sale that may be counted twice, and never "Agrees" (V549). Every value is made up.
 * Sabotage: tests/sabotage/landing-93-a-real-month.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { heldOf, reconciliationOf, toLookAt } from '../../../src/modules/finance/checks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/core/db/rpc', () => ({ rpc: rpcMock }));
const { WholeCompanyImport } = await import('../../../src/modules/finance/screens/WholeCompanyImport');

const CSV = [
  'Type,Invoice Reference #,Customer Name,Item Is Taxable,Invoice Create Date,Invoice Status,Invoice Total,' +
    'Last Status At,Item Total,Product,Name,Invoice Number,Sale Branch',
  'invoice,9900000001,TEST Harbour,,06/10/2026 04:19:47 PM,Fully Paid,100,,,,,,',
  'invoice,9900000002,TEST Harbour,,06/10/2026 04:19:47 PM,Fully Paid,50,,,,,,',
].join('\n');
let csv = CSV;
let options = ['one'];
const TWO = { id: 'two', name_en: 'TEST Garden Services', name_ar: 'حديقة تجريبية' };
const ONE = { id: 'one', name_en: 'TEST Harbour Services', name_ar: 'خدمات تجريبية' };

let root: Root | null = null;
let box: HTMLElement;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const open = async (locale: 'en' | 'ar' = 'en') => {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () =>
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <WholeCompanyImport onStage={() => {}} />
      </NextIntlClientProvider>,
    ),
  );
  const input = box.querySelector<HTMLInputElement>('[data-import-whole-file]')!;
  Object.defineProperty(input, 'files', { value: [{ name: 'made-up.csv', text: async () => csv }] });
  await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await settle();
};
const press = async (el: Element) => {
  await act(async () => (el as HTMLElement).click());
  await settle();
};

beforeEach(() => {
  options = ['one'];
  csv = CSV;
  rpcMock.mockImplementation(async (name: string) => {
    if (name === 'import_route')
      return {
        organisations: [ONE, TWO],
        rows: [2, 3].map((row_no) => ({ row_no, partner_id: null, options, why: 'maybe' })),
      };
    if (name === 'import_ledger') return { records: [] };
    if (name === 'finance_import_rule_check') return { excluded: false, numbers: [] };
    return [];
  });
});
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('the dates and the columns of a file of every organisation (V851, V852)', () => {
  it('says which column is missing, and shows nothing to confirm', async () => {
    csv = CSV.replace('Invoice Create Date', 'Some Other Date');
    await open();
    expect(box.querySelector('[role="alert"]')!.textContent).toContain('Invoice Create Date / Proforma Date');
    expect(box.querySelector('[data-import-whole-confirm]')).toBeNull();
    expect(box.querySelector('[data-import-whole-names]')).toBeNull();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('says it when the two dates of an invoice differ, with its row', async () => {
    csv = CSV.split('\n')
      .map((l, i) => l + (i === 0 ? ',Proforma Date' : `,${i === 1 ? '20' : '06'}/10/2026`))
      .join('\n');
    await open();
    expect(box.textContent).toContain('Creation date and proforma date differ: the creation date is used · Row 2');
  });
});

describe('a file with no client number', () => {
  it('imports nothing by a name until a person ticks it', async () => {
    await open();
    expect(box.textContent).toContain('TEST Harbour is TEST Harbour Services · 2 rows');
    expect(box.querySelector('[data-import-whole-confirm]')).toBeNull();
    const boxes = [...box.querySelectorAll('[role="checkbox"]')];
    expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'false']);
    expect(box.querySelector<HTMLButtonElement>('[data-import-whole-use-names]')!.disabled).toBe(true);

    await press(boxes[1]!);
    await press(box.querySelector('[data-import-whole-use-names]')!);
    expect(box.querySelector('[data-import-whole-names]')).toBeNull();
    expect(box.querySelector('[data-import-whole-organisation]')!.textContent).toContain('150');
    expect(box.querySelector('[data-import-whole-confirm]')).not.toBeNull();
  });

  it('lets a person choose between two organisations, one at a time', async () => {
    options = ['one', 'two'];
    await open();
    const boxes = () => [...box.querySelectorAll('[role="checkbox"]')];
    const on = () => boxes().map((b) => b.getAttribute('aria-checked'));
    expect(on(), 'there is no tick for all: one name cannot be both').toEqual(['false', 'false']);
    await press(boxes()[0]!);
    await press(boxes()[1]!);
    expect(on()).toEqual(['false', 'true']);
    await press(box.querySelector('[data-import-whole-use-names]')!);
    expect(box.querySelector('[data-import-whole-organisation]')!.textContent).toContain('TEST Garden Services');
  });

  it('says why an unpaid invoice adds no revenue, and calls one row a row', async () => {
    csv = CSV.replace('Fully Paid,50', 'Published - Pending Payment,50');
    const said = async (locale: 'en' | 'ar') => {
      await open(locale);
      await press(box.querySelectorAll('[role="checkbox"]')[1]!);
      await press(box.querySelector('[data-import-whole-use-names]')!);
      return box.querySelector('[data-import-whole-organisation]')!.textContent!;
    };
    const english = await said('en');
    expect(english).toContain('Not paid yet (Published - Pending Payment): shown in Owed, not counted · Row 3');
    act(() => root!.unmount());
    expect(await said('ar')).toContain('· الصف 3');
  });

  it('says it in Arabic too', async () => {
    await open('ar');
    expect(box.textContent).toContain('TEST Harbour هي خدمات تجريبية · صفان');
  });

  it('takes an Excel file as well as a CSV', async () => {
    await open();
    expect(box.querySelector('[data-import-whole-file]')!.getAttribute('accept')).toContain('.xlsx');
  });
});

describe('Checks', () => {
  const side = { units: 2, revenue: 2000, cost: null, profit: null };
  it('a sale that may be counted twice is a gap, never an agreement', () => {
    const gap = {
      kind: 'maybe_twice',
      number: '9900000011',
      left: 2000,
      right: 1000,
      difference: 1000,
      failing: false,
    };
    const read = reconciliationOf({ overview: side, ledger: side, gaps: [gap] });
    expect(read).toMatchObject({ agrees: false, failing: 0 });
  });

  it('receipts that add up to less are something to look at, never a small difference (V857)', () => {
    const gap = { kind: 'receipts_short', number: '9900000012', left: 500, right: 420, difference: 80, failing: false };
    const read = reconciliationOf({ overview: side, ledger: side, gaps: [gap] });
    expect(read).toMatchObject({ agrees: false, failing: 0, gaps: [{ kind: 'receipts_short', difference: 80 }] });
    expect(toLookAt('receipts_short')).toBe(true);
    expect(toLookAt('row_profit')).toBe(false);
  });

  it('lists the expenses and billing invoices left out, with why', () => {
    const row = (reason: string) => ({ reason, source: 'import', number: '9900000011', amount: 70, counted: false });
    const read = heldOf({
      rows: [
        row('cost_no_sale'),
        row('cost_billing'),
        row('cost_not_paid'),
        row('cost_typed_here'),
        row('cost_alike'),
        row('billing_over'),
        row('billing_alone'),
        row('billing_cancelled'),
        row('cancelled_here'),
      ],
      totals: {},
    });
    expect(read?.rows.map((r) => r.reason)).toEqual([
      'cost_no_sale',
      'cost_billing',
      'cost_not_paid',
      'cost_typed_here',
      'cost_alike',
      'billing_over',
      'billing_alone',
      'billing_cancelled',
      'cancelled_here',
    ]);
  });
});
