// @vitest-environment jsdom
/**
 * Landing 66 (F-01, "sort lost on Back") — the partners list on screen: it opens in the order the address names
 * (so Back from a record, a refresh and a shared link keep it), a press on a column writes the new order into the
 * address without a new step in the history, and the cards' own links carry it. Made-up rows only.
 * Sabotage: tests/sabotage/landing-66.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { emptyFilters } from '../../../src/modules/partners/list/filters';
import type { PartnerRow, PartnersAnswer } from '../../../src/modules/partners/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ADDRESS = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(ADDRESS.search),
}));
// 0 is "not measured": the full table, as on a wide desk
vi.mock('@/modules/partners/list/useElementWidth', () => ({ useElementWidth: () => [{ current: null }, 0] }));
const nothing = () => null;
vi.mock('@/ui/SavedViewsBar', () => ({ SavedViewsBar: nothing }));
vi.mock('@/ui/BulkBar', () => ({ BulkBar: nothing }));
vi.mock('@/modules/partners/screens/NewPartnerDialog', () => ({ NewPartnerDialog: nothing }));
vi.mock('@/modules/partners/screens/PartnerHover', () => ({
  PartnerHover: ({ children }: { children: unknown }) => children,
}));

const { PartnersList } = await import('../../../src/modules/partners/screens/PartnersList');

const row = (n: number): PartnerRow =>
  ({
    id: `made-up-${n}`,
    number: `DK-P-99000${n}`,
    trade_name_en: `Made-up Org ${n}`,
    trade_name_ar: null,
    type: 'corporate',
    status: 'active',
    owner_id: null,
    sides: [],
    priority_id: null,
    key_partner: false,
    logo_file_id: null,
    last_activity_on: '2026-11-04',
    flags: [],
    archived: false,
    version: 1,
    created_at: '2026-01-01T00:00:00Z',
  }) as PartnerRow;
const answer: PartnersAnswer = { total: 2, rows: [row(1), row(2)] };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  ADDRESS.search = '';
  vi.restoreAllMocks();
});
const draw = (search = '') => {
  ADDRESS.search = search;
  // jsdom has no matchMedia: a desk, never a phone
  window.matchMedia ??= ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as never;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <PartnersList
          me={{ person: { id: 'made-up-person' }, levels: { clients: 'full' }, capabilities: [] } as never}
          side="client"
          title="Partners"
          // the server's render of a list restored by Back knows no sort: the address the browser holds does
          filters={emptyFilters()}
          answer={answer}
          failed={false}
          failure={null}
          partial={false}
          counts={{ all: 2, active: 2, prospects: 0, stale: 0, quiet: 0 }}
          org={{ people: [], departments: [] } as never}
          types={[]}
          sideTypes={[]}
          tiers={[]}
          priorities={[]}
        />
      </NextIntlClientProvider>,
    );
  });
};
const sorted = () =>
  [...document.querySelectorAll('th[aria-sort]')].map(
    (th) => `${th.textContent?.trim()}:${th.getAttribute('aria-sort')}`,
  );
const headerButton = (name: string) =>
  [...document.querySelectorAll('th button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

describe('the list opens in the order its address names', () => {
  it('no sort in the address: no column is sorted', () => {
    draw();
    expect(sorted()).toEqual([]);
  });
  it('?sort=owner_id.desc: the Responsible column is sorted, Z to A', () => {
    draw('sort=owner_id.desc');
    expect(sorted()).toEqual(['Responsible:descending']);
  });
  it('?sort=trade_name_en: the name column, A to Z', () => {
    draw('sort=trade_name_en');
    expect(sorted()).toEqual([`${en.partners.columns.name}:ascending`]);
  });
  it('a column the table does not know is no sort, never an error', () => {
    draw('sort=nothing.desc');
    expect(sorted()).toEqual([]);
  });
});

describe('a press on a column writes the order into the address', () => {
  it('replaces the address — no new step in the history — and keeps what else it holds', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    draw();
    // the table picks a column's first direction itself; the address says whichever it is, and the next press the other
    const address = () =>
      sorted()[0] === 'Responsible:descending' ? '/partners?sort=owner_id.desc' : '/partners?sort=owner_id';
    act(() => headerButton('Responsible').click());
    const first = sorted()[0];
    expect(['Responsible:ascending', 'Responsible:descending']).toContain(first);
    expect(replace).toHaveBeenCalledTimes(1);
    // the router takes the new address as the page's own only when no state of its own is handed back
    expect(replace.mock.calls[0]![0], 'the state handed to the browser').toBeNull();
    expect(replace.mock.calls[0]![2]).toBe(address());
    act(() => headerButton('Responsible').click());
    expect(sorted()[0], 'the second press turns the order round').not.toBe(first);
    expect(replace.mock.calls[1]![2]).toBe(address());
    expect(push, 'Back still leaves the list in one step').not.toHaveBeenCalled();
  });
  it('the cards’ links carry the order on screen', () => {
    draw('sort=owner_id.desc');
    const stale =
      document.querySelector('[data-kpi="stale"]')?.closest('a') ?? document.querySelector('a[data-kpi="stale"]');
    const href = stale?.getAttribute('href') ?? document.querySelector('[data-kpi="stale"] a')?.getAttribute('href');
    expect(href).toBe('/partners?stale=1&sort=owner_id.desc');
  });
});
