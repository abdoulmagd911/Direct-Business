// @vitest-environment jsdom
/**
 * Landing 66 — a discount code's page (the review of 2 Dec):
 *   F-10  the page's link into Finance opens the Ledger tab, filtered to the code, over the days its uses span
 *         (`/finance?code=…` alone opens the Overview since Finance has tabs);
 *   F-12  each recorded use's invoice number is a link to that invoice's day in the Ledger, a use shows the reason
 *         typed with it, who recorded it and when, and so does each partner the code is shown under — whose name is
 *         the way to its record;
 *   and none of the links into Finance is offered to a reader with no level there.
 * Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-66.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { codeLedgerHref, invoiceHrefOf } from '../../../src/modules/codes/links';
import type { CodeDetail, CodeLedgerRow, CodeReasons } from '../../../src/modules/codes/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const { CodesScreen } = await import('../../../src/modules/codes/screens/CodesScreen');

const aUse = (over: Partial<CodeLedgerRow>): CodeLedgerRow => ({
  use_id: 'u',
  invoice_id: 'inv',
  ref: '7001',
  created_on: '2026-11-01',
  status_word: null,
  discount_sar: 60,
  source: 'manual',
  direct_url: null,
  counted: true,
  revenue: 450,
  cost: 300,
  profit: 150,
  excluded_reason: null,
  ...over,
});
const detail: CodeDetail = {
  id: 'a',
  code: 'MADEUP10',
  valid_from: '2026-11-01',
  valid_to: null,
  state: 'active',
  partner_id: 'p-1',
  partner_name: 'Made-up Travel',
  partner_name_ar: 'سفر تجريبي',
  fee_percent: 10,
  totals: { total_discount: 120, total_collected: 900, total_cost: 600, total_profit: null, units: 2 },
  ledger: [
    aUse({ use_id: 'u-1', ref: '7001', created_on: '2026-11-03', direct_url: 'https://example.test/7001' }),
    aUse({ use_id: 'u-2', ref: '7002', created_on: '2026-11-20' }),
    aUse({ use_id: 'u-held', ref: '7003', created_on: '2026-10-28', counted: false, status_word: 'Partially paid' }),
    aUse({ use_id: 'u-out', ref: '7004', created_on: '2026-11-09', counted: false, excluded_by: 'row' }),
  ],
  attributions: [
    {
      id: 'at-1',
      partner_id: 'p-2',
      partner_name: 'Made-up Events',
      partner_name_ar: 'فعاليات تجريبية',
      is_promo: true,
    },
  ],
};
const reasons: CodeReasons = {
  uses: [
    {
      use_id: 'u-1',
      reason: 'made up: the client asked by phone',
      source: 'manual',
      recorded_by: 'person-1',
      recorded_at: '2026-11-04T09:00:00Z',
    },
    // the promo import records a use with no reason
    { use_id: 'u-2', reason: null, source: 'promo', recorded_by: 'person-1', recorded_at: '2026-11-21T09:00:00Z' },
  ],
  attributions: [
    { id: 'at-1', reason: 'made up: their campaign', recorded_by: 'person-2', recorded_at: '2026-11-05T09:00:00Z' },
  ],
};
const people = { 'person-1': 'Made-up Recorder', 'person-2': 'Made-up Second' };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});
const draw = async (over: { financeOpen?: boolean; reasons?: CodeReasons | null; locale?: 'en' | 'ar' } = {}) => {
  const locale = over.locale ?? 'en';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <CodesScreen
          rows={[]}
          detail={detail}
          companyRows={[]}
          partners={[]}
          full={false}
          selectedId="a"
          listFailed={false}
          detailFailed={false}
          companiesFailed={false}
          files={[]}
          filesFailed={false}
          reasons={over.reasons === undefined ? reasons : over.reasons}
          people={people}
          financeOpen={over.financeOpen ?? true}
        />
      </NextIntlClientProvider>,
    );
  });
};
const q = (sel: string) => document.querySelector(sel);
const use = (id: string) => q(`[data-code-use="${id}"]`)!;

describe('F-10 — the code’s link into Finance opens its invoices in the Ledger', () => {
  it('the Ledger tab, filtered to the code, over the days its uses span', async () => {
    await draw();
    expect((q('[data-code-finance-link]') as HTMLAnchorElement).getAttribute('href')).toBe(
      '/finance?period=custom&from=2026-10-28&to=2026-11-20&code=MADEUP10&tab=ledger#finance-ledger',
    );
  });
  it('a code with no recorded use keeps the page’s own period', () => {
    expect(codeLedgerHref({ code: 'MADE UP', ledger: [] })).toBe('/finance?code=MADE+UP&tab=ledger#finance-ledger');
  });
  it('is not offered to a reader with no level on Finance', async () => {
    await draw({ financeOpen: false });
    expect(q('[data-code-finance-link]')).toBeNull();
  });
});

describe('F-12 — a use’s invoice number is the way to that invoice', () => {
  it('opens the Ledger on the invoice’s own day', async () => {
    await draw();
    const link = use('u-1').querySelector('[data-code-invoice-link]') as HTMLAnchorElement;
    expect(link.textContent).toBe('7001');
    expect(link.getAttribute('href')).toBe('/finance?period=custom&from=2026-11-03&to=2026-11-03#finance-ledger');
    expect(link.getAttribute('aria-label')).toBe('Open invoice 7001 in Finance');
  });
  it('a use that is not fully paid yet points at "Not yet counted"; an excluded one at the Ledger’s rows', () => {
    expect(invoiceHrefOf(detail.ledger[2]!)).toBe(
      '/finance?period=custom&from=2026-10-28&to=2026-10-28#finance-ledger-waiting',
    );
    expect(invoiceHrefOf(detail.ledger[3]!)).toBe(
      '/finance?period=custom&from=2026-11-09&to=2026-11-09#finance-ledger',
    );
  });
  it('the stored Direct link stays beside it', async () => {
    await draw();
    expect(use('u-1').querySelector('a[target="_blank"]')!.getAttribute('href')).toBe('https://example.test/7001');
  });
  it('with no level on Finance the number is plain text, never a link to "no access"', async () => {
    await draw({ financeOpen: false });
    expect(use('u-1').querySelector('[data-code-invoice-link]')).toBeNull();
    expect(use('u-1').textContent).toContain('7001');
  });
});

describe('F-12 — a use and a partner say why they were recorded', () => {
  it('a use shows its reason, who recorded it and when', async () => {
    await draw();
    const line = use('u-1').querySelector('[data-code-reason]')!;
    expect(line.textContent).toContain('made up: the client asked by phone');
    expect(line.textContent).toContain('Made-up Recorder');
    expect(line.textContent).toContain('4 Nov 2026');
  });
  it('a use with no reason on record shows no line', async () => {
    await draw();
    expect(use('u-2').querySelector('[data-code-reason]')).toBeNull();
    expect(use('u-held').querySelector('[data-code-reason]')).toBeNull();
  });
  it('a partner the code is shown under is a link to its record, with its reason', async () => {
    await draw();
    const box = q('[data-code-attributions]')!;
    const link = box.querySelector('[data-code-partner]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/partners/p-2');
    expect(link.textContent).toBe('Made-up Events');
    expect(box.querySelector('[data-code-reason]')!.textContent).toContain('made up: their campaign');
    expect(box.querySelector('[data-code-reason]')!.textContent).toContain('Made-up Second');
  });
  it('names the partner in Arabic on the Arabic page', async () => {
    await draw({ locale: 'ar' });
    expect(q('[data-code-attributions] [data-code-partner]')!.textContent).toBe('فعاليات تجريبية');
  });
  it('when the reasons did not load, the page still draws — without the lines', async () => {
    await draw({ reasons: null });
    expect(q('[data-code-ledger]')).not.toBeNull();
    expect(q('[data-code-reason]')).toBeNull();
  });
});
