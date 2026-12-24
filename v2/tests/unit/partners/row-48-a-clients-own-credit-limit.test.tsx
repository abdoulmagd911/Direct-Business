// @vitest-environment jsdom
/**
 * Row 48 (V589, V590): a client's own credit limit on its record. The limit in force is the newest whose day has come,
 * a later one is said beside it, 0 reads "Prepaid only", a postpaid client with none of its own shows the limit of
 * every postpaid client, and a reader without Finance sees nothing. Every value is made up.
 * Sabotage: tests/sabotage/row-48.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { OrgAnswer } from '../../../src/modules/org/types';
import type { CreditLimit, Identifier } from '../../../src/modules/partners/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const asked: string[] = [];
vi.mock('@/core/db/rpc', () => ({
  rpc: async (fn: string) => {
    asked.push(fn);
    return { amount: 750_000, can_edit: false, is_default: true, set_at: null };
  },
}));

const { limitsOn, isPostpaid, parseOwnLimit } = await import('../../../src/modules/partners/credit');
const { CreditLimitField } = await import('../../../src/modules/partners/screens/record/CreditLimitField');

const limit = (id: string, amount: number, from: string): CreditLimit => ({
  id,
  amount_sar: amount,
  prepaid_only: amount === 0,
  effective_from: from,
  approved_by: 'p-made-up',
  reason: 'made up',
});
const number = (subkind: string) => ({ kind: 'payments_client_id', subkind }) as Identifier;
const org = {
  departments: [],
  teams: [],
  roles: [],
  people: [{ id: 'p-made-up', full_name_en: 'Made Up Head', full_name_ar: 'رئيس تجريبي' }],
} as unknown as OrgAnswer;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  asked.length = 0;
  document.body.innerHTML = '';
});
async function draw(
  credit_limits: CreditLimit[] | null,
  { identifiers = [] as Identifier[], mayChange = false, locale = 'en' as 'en' | 'ar' } = {},
) {
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () =>
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        <CreditLimitField
          card={{ id: 'c-made-up', identifiers, credit_limits }}
          org={org}
          mayChange={mayChange}
          onDone={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
  return box;
}

describe('the limit in force', () => {
  const old = limit('a', 50_000, '2026-01-01');
  const today = limit('b', 80_000, '2026-06-10');
  const later = limit('c', 90_000, '2026-08-01');
  it('is the newest whose day has come, and starts on its own day', () => {
    expect(limitsOn([later, old, today], '2026-06-10').now?.id).toBe('b');
    expect(limitsOn([later, old, today], '2026-06-09').now?.id).toBe('a');
  });
  it('a later one waits, the nearest first', () => {
    const last = limit('d', 95_000, '2026-09-01');
    expect(limitsOn([last, later, old], '2026-06-10').next.map((l) => l.id)).toEqual(['c', 'd']);
  });
  it('only a postpaid client number makes a client postpaid', () => {
    expect(isPostpaid([number('postpaid')])).toBe(true);
    expect(isPostpaid([number('prepaid'), number('tender')])).toBe(false);
  });
});

describe('what is typed', () => {
  it('0 is a limit, Prepaid only', () => expect(parseOwnLimit(' 0 ')).toBe(0));
  it('whole riyals are read, commas or not', () => {
    expect(parseOwnLimit('50,000')).toBe(50_000);
    expect(parseOwnLimit('50000')).toBe(50_000);
  });
  it('nothing, a minus and words are refused', () => {
    for (const bad of ['', '-5', 'ten', '0.5']) expect(parseOwnLimit(bad), bad).toBeNull();
  });
});

describe('on the record', () => {
  it('its own limit, its day and who approved it', async () => {
    const box = await draw([limit('a', 50_000, '2026-01-01')], { identifiers: [number('postpaid')] });
    expect(box.textContent).toContain('50,000');
    expect(box.textContent).toContain('approved by Made Up Head');
    expect(asked, 'a client with its own limit does not ask for the other').toEqual([]);
  });
  it('0 reads Prepaid only', async () => {
    const box = await draw([limit('a', 0, '2026-01-01')]);
    expect(box.textContent).toContain('Prepaid only');
    expect(box.textContent).not.toContain('SAR');
  });
  it('a postpaid client with none shows the limit of every postpaid client, and says so', async () => {
    const box = await draw([], { identifiers: [number('postpaid')] });
    expect(box.textContent).toContain('750,000');
    expect(box.textContent).toContain('The limit for every postpaid partner');
  });
  it('a prepaid client with none shows no figure', async () => {
    const box = await draw([], { identifiers: [number('prepaid')] });
    expect(box.textContent).toContain('—');
    expect(asked).toEqual([]);
  });
  it('a reader the database gave no limits to sees nothing', async () => {
    expect((await draw(null, { identifiers: [number('postpaid')], mayChange: true })).textContent).toBe('');
    expect(asked).toEqual([]);
  });
  it('the button is only for one who may set it', async () => {
    expect((await draw([])).querySelector('button')).toBeNull();
    act(() => root?.unmount());
    expect((await draw([], { mayChange: true })).querySelector('button')?.textContent).toBe('Set its own limit');
  });
  it('in Arabic', async () => {
    const box = await draw([limit('a', 0, '2026-01-01')], { locale: 'ar' });
    expect(box.textContent).toContain('دفع مسبق فقط');
    expect(box.textContent).toContain('رئيس تجريبي');
  });
});
