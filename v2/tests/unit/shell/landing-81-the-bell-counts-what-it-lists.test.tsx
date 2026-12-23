// @vitest-environment jsdom
/**
 * Landing 81 (V720) — the bell's numbers are the items a person sees. Comment notices of one record on one day are ONE
 * item, so the badge, a tab and a day's head count them once; unread notices past the newest hundred are said under the
 * list, so the numbers still add up. Every name is made up. Sabotage: tests/sabotage/landing-81.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { shownItems, unreadOf } from '../../../src/core/notify/shown';
import type { Notification } from '../../../src/core/notify/useNotifications';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/core/auth/me-context', () => ({ useMe: () => ({ person: { id: 'me' } }) }));
vi.mock('@/core/commands/refetch', () => ({ onRefetch: () => () => {} }));
let answer: unknown = null;
vi.mock('@/core/db/rpc', () => ({ rpc: async () => answer }));
vi.mock('@/core/db/client', () => ({ browserDb: () => ({}) }));

const { NotificationsPanel } = await import('../../../src/ui/shell/NotificationsPanel');
const { useNotifications } = await import('../../../src/core/notify/useNotifications');

const NOW = new Date().toISOString();
const notice = (id: string, extra: Partial<Notification> = {}): Notification => ({
  id,
  kind: 'assigned',
  entity: 'task',
  entity_id: `task-${id}`,
  request_id: null,
  actor_id: null,
  actor_name_en: 'TEST Person',
  actor_name_ar: null,
  label_key: null,
  label_args: null,
  created_at: NOW,
  read_at: null,
  ...extra,
});
const comment = (id: string, extra: Partial<Notification> = {}) =>
  notice(id, { kind: 'commented', entity: 'partner', entity_id: 'p-1', ...extra });
// four comments on one record, one task assigned, one read notice: three items, two of them unread
const ROWS = [comment('c1'), comment('c2'), comment('c3'), comment('c4'), notice('a1'), notice('r1', { read_at: NOW })];

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

/** The shell's own two pieces: the hook that reads the bell, and the panel it feeds; the badge is `unread`. */
function Bell() {
  const n = useNotifications('all');
  return (
    <>
      <output data-badge>{n.unread ?? ''}</output>
      <NotificationsPanel
        open
        onOpenChange={() => {}}
        tab="all"
        onTabChange={() => {}}
        items={n.items}
        tabUnread={n.tabUnread}
        older={n.older}
        failed={n.failed}
        reload={n.reload}
        markRead={n.markRead}
        snooze={n.snooze}
      />
    </>
  );
}
const open = async (rows: Notification[], unread: number, assigned: number) => {
  answer = { rows, unread, unread_mentions: 0, unread_assigned: assigned };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <Bell />
      </NextIntlClientProvider>,
    );
  });
  await act(async () => {});
};
const badge = () => document.querySelector('[data-badge]')!.textContent;
const unreadItems = () => document.querySelectorAll('[data-notification][data-unread]').length;

describe('the bell counts what it lists', () => {
  it('four comments on one record and one task are two unread: the badge, the day head and the list agree', async () => {
    await open(ROWS, 5, 1);
    expect(unreadItems(), 'two unread items are drawn').toBe(2);
    expect(badge(), 'the badge is those two').toBe('2');
    expect(document.querySelector('[data-notifications-group-unread]')!.textContent, 'and the day says two').toBe(
      '2 unread',
    );
    const tabs = [...document.querySelectorAll('[role="tab"]')].map((x) => x.textContent!.replace(/\D/g, ''));
    expect(tabs, 'All 2, Mentions none, Assigned 1').toEqual(['2', '', '1']);
    expect(document.querySelector('[data-notifications-older]'), 'nothing older is left out').toBeNull();
  });

  it('unread notices past what the list holds are in the number and said under the list', async () => {
    await open(ROWS, 8, 1);
    expect(badge(), 'two listed and three older').toBe('5');
    expect(document.querySelector('[data-notifications-older]')!.textContent).toBe(
      '3 older unread notices are not listed',
    );
  });

  it('comments of two records, or of two days, stay apart; one unread among them makes the item unread', () => {
    const items = shownItems([
      comment('1', { read_at: NOW }),
      comment('2'),
      comment('3', { entity_id: 'p-2' }),
      comment('4', { created_at: '2026-01-05T08:00:00Z' }),
    ]);
    expect(items.map((s) => [s.count, s.unread])).toEqual([
      [2, true],
      [1, true],
      [1, true],
    ]);
    expect(unreadOf([comment('1', { read_at: NOW })], 0)).toEqual({ total: 0, older: 0 });
  });
});
