// @vitest-environment jsdom
/**
 * An invoice's change in Activity, in History, in the export and in the bell says what a person changed (V899): never
 * where the app keeps that a field came from ("Src: row: person"), nor the same status twice ("Status raw"). Its other
 * fields have words in both languages. Every value is made up. Sabotages: tests/sabotage/invoice-changes-in-words.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { activitySheet } from '../../../src/modules/settings/activity-export';
import { shownFields } from '../../../src/ui/record/diff-words';
import type { HistoryRow } from '../../../src/ui/record/history';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/activity',
}));
vi.mock('@/core/auth/me-context', () => ({ useMe: () => ({ person: { id: 'p1' } }), useMaybeMe: () => null }));
vi.mock('@/core/db/rpc', () => ({ rpc: vi.fn() }));
const { ActivityTimeline } = await import('../../../src/ui/record/ActivityTimeline');

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = '';
});
const change = (before: Record<string, unknown>, after: Record<string, unknown>): HistoryRow => ({
  request_id: 'r1',
  at: '2026-12-31T09:00:00+03:00',
  actor_id: 'p1',
  kind: 'ui',
  label_key: null,
  label_args: null,
  reason: null,
  undone: false,
  undo_of: null,
  changes: [{ entity: 'invoice', id: 'i1', action: 'update', fields: Object.keys(after), before, after }],
});
const cancelled = change(
  { src: { _row: 'person' }, status_id: 'Fully Paid', status_raw: 'Fully Paid' },
  { src: { _row: 'person', status_id: 'person' }, status_id: 'Cancelled', status_raw: 'Cancelled' },
);
const read = async (row: HistoryRow, locale: 'en' | 'ar' = 'en') => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <ActivityTimeline rows={[row]} people={{ p1: { displayName: 'Test Admin' } } as never} />
      </NextIntlClientProvider>,
    );
  });
  return host.textContent!;
};

describe('an invoice’s change reads in plain words', () => {
  it('a cancelled invoice says its status once, and not where the field came from', async () => {
    const said = await read(cancelled);
    expect(said).toContain('Invoice changed: Status');
    expect(said).toContain('Status: Fully Paid → Cancelled');
    expect(said).not.toMatch(/src|raw|person/i);
    expect(said.match(/Fully Paid/g)).toHaveLength(1);
  });

  it('and in Arabic with no English field name', async () => {
    const said = await read(cancelled, 'ar');
    expect(said).toContain('الحالة');
    expect(said).not.toMatch(/src|status|raw/i);
  });

  it('a changed product is said once, on the invoice and on its line', async () => {
    const said = await read(
      change(
        { product_id: 'Insurance', product_raw: 'Direct Insurance' },
        { product_id: 'Packages', product_raw: 'Direct Packages' },
      ),
    );
    expect(said).toContain('Invoice changed: Product');
    expect(said).toContain('Product: Insurance → Packages');
    expect(said).not.toMatch(/Product, Product|Direct/);
    expect(shownFields(['product_id', 'service_id', 'product_raw'])).toEqual(['product_id', 'service_id']);
    expect(shownFields(['product_raw', 'client_id_raw'])).toEqual(['product_raw', 'client_id_raw']);
  });

  it('an expense’s status, a commission and a deal type read in words, in both languages', () => {
    const codes = {
      status: ['approved', 'pending', 'under_review', 'cancelled', 'rejected', 'issued'],
      expense_status: ['approved', 'pending', 'under_review', 'cancelled', 'rejected', 'issued'],
      commission_type: ['airlines', 'provider', 'cashback', 'study_abroad', 'other'],
      deal_type: ['prepaid', 'postpaid', 'tender', 'promo'],
    };
    for (const words of [en, ar])
      for (const [field, keys] of Object.entries(codes))
        expect(Object.keys(words.activity.values[field as keyof typeof codes])).toEqual(expect.arrayContaining(keys));
  });

  it('a status changed only as it was written still shows', () => {
    expect(shownFields(['src', 'status_raw'])).toEqual(['status_raw']);
    expect(shownFields(['status_id', 'status_raw', 'expense_status_raw'])).toEqual(['status_id', 'expense_status_raw']);
  });

  it('a change with nothing to say to a person still makes a sentence', async () => {
    expect(await read(change({ src: null }, { src: { _row: 'person' } }))).toContain('Invoice changed: some details');
  });

  it('every field a person types on an invoice has its word in both languages', () => {
    const typed =
      'ref customer_name customer_email client_id_raw created_on paid_on total_sar commission_type commission_proof ' +
      'product_id name qty unit_price expense_type amount_sar status_id status merchant id_reference deal_type ' +
      'method paid_by ref_at_method note';
    const missing = typed
      .split(' ')
      .flatMap((f) =>
        Object.entries({ en, ar }).flatMap(([name, words]) =>
          f in words.activity.fields ? [] : [`${name}: activity.fields.${f}`],
        ),
      );
    expect(missing).toEqual([]);
  });

  it('the exported file leaves the same fields out', () => {
    const t = Object.assign((k: string) => k, { has: () => false });
    const sheet = activitySheet(
      { head: (k: string) => k, yes: () => '', date: (d: string) => d, t, locale: 'en' } as never,
      [cancelled],
      { person: () => 'Test Admin', entity: (k) => k, value: (_r, _f, v) => String(v) },
    );
    const text = JSON.stringify(sheet);
    expect(text).toContain('Status: Cancelled');
    expect(text).not.toMatch(/Src|raw/);
  });
});
