// @vitest-environment jsdom
/**
 * Landing 66 — partner records (the review of 2 Dec):
 *   F-05  an organisation named "… Company" is edited and saved like any other: its name is its own, never the app's
 *         wording, so the trade name is not asked for the names the app never says — in Edit and in New;
 *   F-06  the tier box offers "None" as a choice of its own, and choosing it sends an empty tier (which the database
 *         clears) — in the side's dialog and in New;
 *   F-01  the list's sort rides the address, reads back from it, and every other move of the list keeps it;
 *   F-07  the record's files heading names the side it is open on;
 *   F-04  removing the primary contact says what follows when another contact stays.
 * Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-66.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import {
  SORT_COLUMNS,
  addressOf,
  emptyFilters,
  filtersOf,
  readFilters,
  sortText,
  sortingOf,
} from '../../../src/modules/partners/list/filters';
import { removesPrimary } from '../../../src/modules/partners/primary-contact';
import { NO_TIER } from '../../../src/modules/partners/tier-choice';
import type { ListEntry, PartnerCard, SideFull } from '../../../src/modules/partners/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Call = { fn: string; args: Record<string, unknown> };
const calls = vi.hoisted(() => [] as Call[]);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/core/auth/me-context', () => ({ useMe: () => ({ person: { id: 'p1' } }) }));
vi.mock('@/core/db/rpc', () => ({
  rpc: async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    // the search New partner makes for a name already held: nobody holds it
    return fn === 'search' ? { partners: [] } : { request_id: null, version: 2 };
  },
}));
// The kit's Select opens in a layer jsdom cannot press: a plain box with the same choices stands in for it here.
vi.mock('@/ui/Select', () => ({
  Select: ({
    value,
    onValueChange,
    options,
    id,
  }: {
    value?: string;
    onValueChange: (v: string) => void;
    options: { value: string; label: string }[];
    id?: string;
  }) => (
    <select id={id} data-stub-select value={value ?? ''} onChange={(e) => onValueChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

const { EditPartnerDialog } = await import('../../../src/modules/partners/screens/record/EditPartnerDialog');
const { NewPartnerDialog } = await import('../../../src/modules/partners/screens/NewPartnerDialog');
const { SideDialog } = await import('../../../src/modules/partners/screens/record/SideDialogs');
const { FilesSection } = await import('../../../src/modules/partners/screens/record/CompanyTabs');

const entry = (n: string, extra: Partial<ListEntry> = {}) =>
  ({ id: `id-${n}`, key: n, name_en: `Made-up ${n}`, name_ar: `اختبار ${n}`, ...extra }) as unknown as ListEntry;
const ME = { person: { id: 'p1' }, capabilities: [], levels: {} } as never;
const ORG = { people: [] } as never;
const CARD = {
  id: 'made-up-org',
  version: 1,
  trade_name_en: 'TEST Seed Company 07',
  trade_name_ar: null,
  official_name_en: null,
  official_name_ar: null,
  website: null,
  city: null,
  country: null,
  address: null,
  notes: null,
  client_since: null,
  priority_id: null,
  key_partner: false,
} as unknown as PartnerCard;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  calls.length = 0;
});
const draw = (node: React.ReactNode, locale: 'en' | 'ar' = 'en') => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        {node}
      </NextIntlClientProvider>,
    );
  });
};
const q = (sel: string) => document.querySelector(sel);
const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
const type = (box: Element, value: string) =>
  act(() => {
    setInput.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
const choose = (box: Element, value: string) =>
  act(() => {
    (box as HTMLSelectElement).value = value;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
const press = async (sel: string) => {
  await act(async () => {
    (q(sel) as HTMLButtonElement).click();
  });
};
const tierBox = () =>
  [...document.querySelectorAll('[data-stub-select]')].find((s) =>
    [...(s as HTMLSelectElement).options].some((o) => o.value === NO_TIER),
  ) as HTMLSelectElement | undefined;

describe('F-05 — an organisation named "… Company" is saved like any other', () => {
  const edit = () =>
    draw(
      <EditPartnerDialog
        open
        onOpenChange={() => {}}
        card={CARD}
        priorities={[]}
        nameOfPerson={() => undefined}
        onDone={() => {}}
      />,
    );

  it('Edit opens with Save on and no complaint about the name it came with', () => {
    edit();
    expect(q('[data-partner-edit-form]')).not.toBeNull();
    expect(q('[data-partner-edit-save]'), 'Save is offered').toHaveProperty('disabled', false);
    expect(document.body.textContent, 'the name is not called a word the app never says').not.toContain('never says');
  });

  it('a change to another field is saved, and only that field is sent', async () => {
    edit();
    const city = [...document.querySelectorAll('[data-partner-edit-form] input')].find(
      (i) => (i.closest('div')?.textContent ?? '').includes('City') && (i as HTMLInputElement).value === '',
    )!;
    type(city, 'Made-up City');
    expect(q('[data-partner-edit-save]')).toHaveProperty('disabled', false);
    await press('[data-partner-edit-save]');
    const save = calls.find((c) => c.fn === 'partner_update');
    expect(save, 'the save went to the database').toBeDefined();
    expect(save!.args.p_changes, 'only what changed is sent — the name is left as it is').toEqual({
      city: 'Made-up City',
    });
  });

  it('Save stays off only while the trade name is empty', () => {
    edit();
    type(q('[data-partner-edit-form] input')!, '   ');
    expect(q('[data-partner-edit-save]')).toHaveProperty('disabled', true);
  });

  it('New partner takes such a name too', () => {
    draw(
      <NewPartnerDialog
        open
        onOpenChange={() => {}}
        side="client"
        me={ME}
        org={ORG}
        types={[entry('hotel')]}
        tiers={[]}
        onCreated={() => {}}
      />,
    );
    type(q('[data-partner-form] input')!, 'Made-up Trading Company');
    choose(document.querySelector('[data-stub-select]')!, 'hotel');
    expect(q('[data-partner-save]'), 'Save is offered').toHaveProperty('disabled', false);
    expect(document.body.textContent).not.toContain('never says');
  });
});

describe('F-06 — a tier can be taken off again', () => {
  const side = {
    side: 'client',
    on: true,
    type: 'hotel',
    tier_id: 'id-gold',
    owner_id: 'p1',
    since: '2026-01-01',
  } as unknown as SideFull;
  const sideDialog = (locale: 'en' | 'ar' = 'en') =>
    draw(
      <SideDialog
        open
        onOpenChange={() => {}}
        partnerId="made-up-org"
        side="client"
        current={side}
        me={ME}
        org={ORG}
        types={[entry('hotel')]}
        tiers={[entry('gold')]}
        onDone={() => {}}
      />,
      locale,
    );

  it('the side’s tier box offers None first, beside the tiers, and opens on the tier the side has', () => {
    sideDialog();
    const box = tierBox()!;
    expect([...box.options].map((o) => o.textContent)).toEqual(['None', 'Made-up gold']);
    expect(box.value).toBe('gold');
  });

  it('says None in Arabic', () => {
    sideDialog('ar');
    expect(tierBox()!.options[0]!.textContent).toBe(ar.common.none);
  });

  it('choosing None sends an empty tier, which the database clears', async () => {
    sideDialog();
    choose(tierBox()!, NO_TIER);
    await press('[data-side-save]');
    const save = calls.find((c) => c.fn === 'partner_side_set');
    expect(save, 'the save went to the database').toBeDefined();
    expect(save!.args.p_values, 'the tier is named, as empty — and nothing else').toEqual({ tier: null });
  });

  it('a side with no tier opens on None and sends nothing about the tier when it is left alone', async () => {
    draw(
      <SideDialog
        open
        onOpenChange={() => {}}
        partnerId="made-up-org"
        side="client"
        current={{ ...side, tier_id: null } as SideFull}
        me={ME}
        org={ORG}
        types={[entry('hotel')]}
        tiers={[entry('gold')]}
        onDone={() => {}}
      />,
    );
    expect(tierBox()!.value).toBe(NO_TIER);
    await press('[data-side-save]');
    expect(
      calls.find((c) => c.fn === 'partner_side_set'),
      'nothing changed, so nothing is sent',
    ).toBeUndefined();
  });

  it('New partner offers None too, and never sends the stand-in value', async () => {
    draw(
      <NewPartnerDialog
        open
        onOpenChange={() => {}}
        side="client"
        me={ME}
        org={ORG}
        types={[entry('hotel')]}
        tiers={[entry('gold')]}
        onCreated={() => {}}
      />,
    );
    type(q('[data-partner-form] input')!, 'Made-up Travel');
    const boxes = [...document.querySelectorAll('[data-stub-select]')] as HTMLSelectElement[];
    choose(boxes[0]!, 'hotel');
    choose(tierBox()!, 'gold');
    choose(tierBox()!, NO_TIER);
    await press('[data-partner-save]');
    const save = calls.find((c) => c.fn === 'partner_create');
    const sent = (save!.args.p_partner as { sides: Record<string, unknown>[] }).sides[0]!;
    expect(sent, 'a side with no tier').toEqual({ side: 'client', type: 'hotel' });
  });
});

describe('F-01 — the list’s sort rides the address', () => {
  const f = (patch = {}) => ({ ...emptyFilters(), ...patch });
  const read = (address: string) => filtersOf(Object.fromEntries(new URL(address, 'http://made-up.test').searchParams));

  it('a sort is written as its column, with .desc for the reverse', () => {
    expect(sortText([{ id: 'owner_id', desc: false }])).toBe('owner_id');
    expect(sortText([{ id: 'owner_id', desc: true }])).toBe('owner_id.desc');
    expect(sortText([])).toBe('');
    expect(addressOf('/partners', f({ sort: 'owner_id.desc' }))).toBe('/partners?sort=owner_id.desc');
    expect(addressOf('/partners', f()), 'no sort, no word in the address').toBe('/partners');
  });

  it('the address reads back to the same sort, for every column the table sorts by', () => {
    for (const id of SORT_COLUMNS)
      for (const desc of [false, true]) {
        const address = addressOf('/suppliers', f({ q: 'made-up', sort: sortText([{ id, desc }]) }));
        expect(sortingOf(read(address).sort), address).toEqual([{ id, desc }]);
        expect(read(address).q, 'and the other filters stay').toBe('made-up');
      }
  });

  it('a column the table does not sort by is no order at all, never an error', () => {
    expect(read('/partners?sort=actions').sort).toBe('');
    expect(read('/partners?sort=drop%20table').sort).toBe('');
    expect(sortingOf('nothing.desc')).toEqual([]);
  });

  it('the sort is never sent to the database: the rows are sorted where they are', () => {
    expect(readFilters('client', f({ sort: 'owner_id.desc' }))).toEqual({ side: 'client' });
  });
});

describe('F-07 — the files heading names the side the record is open on', () => {
  const files = (side: 'client' | 'supplier_partner', locale: 'en' | 'ar' = 'en') =>
    draw(
      <FilesSection partnerId="made-up-org" side={side} files={[]} mayWrite={false} onDone={() => {}} fileKinds={[]} />,
      locale,
    );

  it('says Supplier files on a supplier, Partner files on a partner', () => {
    files('supplier_partner');
    expect(document.body.textContent).toContain('Supplier files');
    expect(document.body.textContent).not.toContain('Partner files');
    act(() => root?.unmount());
    document.body.innerHTML = '';
    files('client');
    expect(document.body.textContent).toContain('Partner files');
  });

  it('in Arabic too', () => {
    files('supplier_partner', 'ar');
    expect(document.body.textContent).toContain(ar.partners.companyFiles.titleBySide.supplier_partner);
    expect(document.body.textContent).not.toContain(ar.partners.companyFiles.titleBySide.client);
  });
});

describe('F-04 — removing the primary contact says what follows', () => {
  const contacts = [
    { id: 'a', is_primary: true },
    { id: 'b', is_primary: false },
  ];
  it('is a removal of that kind only when the primary goes and another contact stays', () => {
    expect(removesPrimary(contacts, { id: 'a' })).toBe(true);
    expect(removesPrimary(contacts, { id: 'b' }), 'a contact that is not primary').toBe(false);
    expect(removesPrimary([contacts[0]!], { id: 'a' }), 'the only contact').toBe(false);
  });
  it('has its sentence in both languages, naming the contact', () => {
    expect(en.partners.contact.removePrimaryBody).toContain('{name}');
    expect(ar.partners.contact.removePrimaryBody).toContain('{name}');
    expect(en.partners.contact.removePrimaryBody).toContain('primary');
  });
});
