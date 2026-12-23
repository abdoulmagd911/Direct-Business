// @vitest-environment jsdom
/**
 * Landing 64 — records that show or keep the wrong thing (the review of 2 Dec). The screen's part of it:
 *  1. B7 · A Responsible picked in Quick add is the one saved, the person adding the task included. Before, picking
 *     myself was dropped as if it were "Default", and the database named the partner's account manager instead.
 *  2. F-16 · Words typed in the partner box are not a choice: while they sit there with no partner picked the box is
 *     not valid, the form is told, and once the box is left the line under it says what to do. Before, the form
 *     saved and the typed name was dropped ("Contract signed with —").
 *  3. The partner box says Partner, in both languages (the owner's word for a company).
 *  4. B16 · A note that is not there offers Recently deleted in one press.
 *  5. F-03 / B12 · Recently deleted reads its list again after a restore and after that restore's Undo.
 * The database's part (B14, B15, B16) is DEL-06, DEL-07 and ASK-04. Every value is made up.
 * Sabotages: tests/sabotage/landing-64.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { ME, OTHER } from './fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
(globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
Element.prototype.scrollIntoView = () => {};

const TEAM = '33333333-3333-4333-8333-333333333333';
const PARTNER = '44444444-4444-4444-8444-444444444444';
const { rpcMock, refreshed, commands } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  refreshed: { count: 0 },
  commands: [] as { after?: () => void; afterUndo?: () => void }[],
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => void (refreshed.count += 1) }),
}));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({ person: { id: ME, team_id: TEAM }, capabilities: ['tasks.assign'], levels: { tasks: 'full' } }),
  useMaybeMe: () => null,
}));
vi.mock('@/core/db/rpc', () => ({ rpc: rpcMock }));
vi.mock('@/ui/Toast', () => ({ toast: { failed: () => {}, done: () => {}, working: () => {}, dismiss: () => {} } }));

const { QuickAddForm } = await import('../../../src/modules/tasks/screens/QuickAdd');
const { PartnerPicker } = await import('../../../src/modules/my-day/screens/PartnerPicker');

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  rpcMock.mockReset();
  refreshed.count = 0;
  commands.length = 0;
  vi.doUnmock('@/core/commands/command');
});

const mount = (node: ReactNode, locale: 'en' | 'ar' = 'en') => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        {node}
      </NextIntlClientProvider>,
    ),
  );
  return host;
};
const type = (box: HTMLInputElement, words: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    set.call(box, words);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const person = (id: string, name: string) => ({
  id,
  full_name_en: name,
  full_name_ar: null,
  badge_kind: 'none',
  badge_value: null,
  team_id: TEAM,
});
const org = {
  departments: [],
  teams: [],
  roles: [],
  people: [person(ME, 'Made-up Lama'), person(OTHER, 'Made-up Nawaf')],
};

describe('B7 · the Responsible picked in Quick add is the one saved', () => {
  it('> picking myself on a partner’s task sends me, not nobody', async () => {
    rpcMock.mockResolvedValue({ id: 't1', number: 'TSK-2026-0001', request_id: 'r1' });
    const el = mount(
      <QuickAddForm
        org={org as never}
        partners={[{ id: PARTNER, name_en: 'Made-up Travel House', name_ar: null }] as never}
        projects={[]}
        priorities={[]}
        initial={{ title: 'Made-up visit', ownerId: ME, partnerId: PARTNER }}
        onClose={() => {}}
      />,
    );
    await act(async () => {
      el.querySelector<HTMLFormElement>('[data-quick-add]')!.requestSubmit();
    });
    await settle();
    const sent = rpcMock.mock.calls.find((c) => c[0] === 'task_create');
    expect(sent, 'the task is created').toBeTruthy();
    expect(sent![1].p_values, 'the Responsible picked is sent: me, with the partner').toEqual({
      title: 'Made-up visit',
      owner_id: ME,
      partner_id: PARTNER,
    });
    // nobody else was named, so the form does not go on to ask "who did it go to"
    expect(rpcMock.mock.calls.some((c) => c[0] === 'task')).toBe(false);
  });
});

describe('F-16 · words typed in the partner box are not a choice', () => {
  const hit = { id: PARTNER, number: 'ORG-0001', trade_name_en: 'Made-up Travel House', trade_name_ar: 'بيت السفر' };

  it('> typed and not picked: the box is not valid, the form is told, and the line shows once the box is left', async () => {
    rpcMock.mockResolvedValue({ partners: [hit] });
    const told: boolean[] = [];
    const el = mount(<PartnerPicker value={null} onChange={() => {}} onUnpicked={(u) => told.push(u)} />);
    const box = el.querySelector<HTMLInputElement>('[data-partner-search]')!;
    expect(box.validity.valid, 'an empty box is fine: a partner is not required').toBe(true);
    expect(told.at(-1)).toBe(false);

    type(box, 'Made-up Tra');
    await settle();
    expect(told.at(-1), 'the form is told words are typed and nothing is picked').toBe(true);
    expect(box.validationMessage).toBe('Not chosen yet. Pick the partner from the list, or clear the box.');
    expect(el.querySelector('[data-partner-unpicked]'), 'no line while the person is still typing').toBeNull();

    act(() => box.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(el.querySelector('[data-partner-unpicked]')?.textContent).toBe(
      'Not chosen yet. Pick the partner from the list, or clear the box.',
    );
    expect(box.getAttribute('aria-invalid')).toBe('true');

    type(box, '');
    expect(told.at(-1), 'clearing the box ends it').toBe(false);
    expect(box.validity.valid).toBe(true);
    expect(el.querySelector('[data-partner-unpicked]')).toBeNull();
  });

  it('> a form holding the box is not sent while a typed name is unpicked', async () => {
    rpcMock.mockResolvedValue({ partners: [] });
    let sent = 0;
    const el = mount(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sent += 1;
        }}
      >
        <PartnerPicker value={null} onChange={() => {}} />
      </form>,
    );
    const form = el.querySelector('form')!;
    type(el.querySelector<HTMLInputElement>('[data-partner-search]')!, 'Made-up name nobody picked');
    await settle();
    act(() => form.requestSubmit());
    expect(sent, 'the form with a typed, unpicked partner is not sent').toBe(0);
    type(el.querySelector<HTMLInputElement>('[data-partner-search]')!, '');
    act(() => form.requestSubmit());
    expect(sent, 'with the box cleared it is').toBe(1);
  });

  it('> the box and its empty answer say Partner, in English and in Arabic', async () => {
    rpcMock.mockResolvedValue({ partners: [] });
    let el = mount(<PartnerPicker value={null} onChange={() => {}} />);
    let box = el.querySelector<HTMLInputElement>('[data-partner-search]')!;
    expect(box.placeholder).toBe('Search partners by name or number');
    type(box, 'zz');
    await settle();
    expect(el.querySelector('[data-partner-hits]')?.textContent).toBe('No partner found');
    act(() => root!.unmount());
    host!.remove();
    el = mount(<PartnerPicker value={null} onChange={() => {}} />, 'ar');
    box = el.querySelector<HTMLInputElement>('[data-partner-search]')!;
    expect(box.placeholder).toBe('ابحث عن شريك بالاسم أو الرقم');
    type(box, 'zz');
    await settle();
    expect(el.querySelector('[data-partner-hits]')?.textContent).toBe('لا يوجد شريك بهذا الاسم');
  });
});

describe('B16 · a note that is not there offers Recently deleted', () => {
  it('> the not-there page links to Recently deleted in one press', async () => {
    vi.resetModules();
    vi.doMock('@/modules/my-day/server', () => ({
      myNote: async () => null,
      activityTypes: async () => [],
      activityOutcomes: async () => [],
    }));
    vi.doMock('next-intl/server', () => ({
      getTranslations: async () => (k: string) => k,
      getLocale: async () => 'en',
    }));
    vi.doMock('@/ui/shell/Page', () => ({ Page: ({ children }: { children: ReactElement }) => children }));
    const { default: NoteRoute } = await import('@/app/(app)/my-day/notes/[id]/page');
    const out = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en}>
        {await NoteRoute({ params: Promise.resolve({ id: '55555555-5555-4555-8555-555555555555' }) })}
      </NextIntlClientProvider>,
    );
    expect(out).toContain('pages.myDay.note.notFound');
    expect(out, 'the link to Recently deleted').toMatch(/data-note-recently-deleted="true" href="\/recently-deleted"/);
    expect(out).toContain('pages.myDay.note.inRecentlyDeleted');
    expect(en.pages.myDay.note.inRecentlyDeleted).toBe('Open Recently deleted');
    expect(ar.pages.myDay.note.inRecentlyDeleted).toBe('افتح «المحذوفة مؤخرًا»');
  });
});

describe('F-03 · Recently deleted reads its list again after a restore and after its Undo', () => {
  it('> both steps ask the page to read again', async () => {
    vi.resetModules();
    vi.doMock('@/core/commands/command', () => ({
      command: async (
        _w: unknown,
        write: () => Promise<unknown>,
        opts: { after?: () => void; afterUndo?: () => void },
      ) => {
        await write();
        commands.push(opts);
      },
    }));
    vi.doMock('@/core/commands/undo', () => ({ restoreRecord: async () => ({ request_id: 'r1' }) }));
    const { RecentlyDeleted } = await import('../../../src/modules/settings/screens/RecentlyDeleted');
    const el = mount(
      <RecentlyDeleted
        rows={[
          {
            entity: 'my_note',
            id: 'n1',
            label: 'Made-up words on the first line',
            deleted_at: '2026-12-22T06:00:00Z',
            deleted_by: null,
            reason: null,
            can_restore: true,
          },
        ]}
        people={{}}
      />,
    );
    expect(el.textContent, 'a removed note is listed by its kind and its words').toContain(
      'My day note · Made-up words on the first line',
    );
    await act(async () => {
      el.querySelector<HTMLButtonElement>('[data-deleted-restore]')!.click();
    });
    await settle();
    expect(commands.length).toBe(1);
    commands[0]!.after?.();
    expect(refreshed.count, 'the list is read again after the restore').toBe(1);
    expect(typeof commands[0]!.afterUndo, 'and the Undo of the restore has its own step').toBe('function');
    commands[0]!.afterUndo?.();
    expect(refreshed.count, 'the list is read again after the restore is undone').toBe(2);
  });
});
