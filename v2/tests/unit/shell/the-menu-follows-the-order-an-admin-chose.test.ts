/**
 * V894 — the menu's order is a setting, one for everyone. With none chosen it is the starting order; a chosen one moves
 * the entries of the desktop menu and More, never the phone bar and never who sees what; a page under another one goes
 * with it; a closed, removed or later page breaks nothing. Every value is made up. Sabotage: tests/sabotage/menu-order.mjs.
 */
import { describe, expect, it } from 'vitest';
import type { Me } from '../../../src/core/auth/me';
import { barFor, inChosenOrder, menuFor, NAV_ENTRIES, navFor, reachableFor } from '../../../src/ui/shell/nav';

const START = ['my_day', 'overview', 'tasks', 'clients', 'pipeline', 'finance', 'kpis', 'reports'];
const ORDER = ['reports', 'finance', 'my_day', 'tasks', 'kpis', 'overview', 'clients', 'pipeline'];
const main = [...new Set(NAV_ENTRIES.map((e) => e.page))];
const me = (order: readonly string[] | undefined, closed: string[] = [], isAdmin = false): Me =>
  ({
    person: { role: { id: 'r', key: isAdmin ? 'admin' : 'member', name_en: 'r', name_ar: null, is_admin: isAdmin } },
    levels: Object.fromEntries(main.map((p) => [p, closed.includes(p) ? 'none' : 'view'])),
    menu_order: order,
  }) as unknown as Me;
const keys = (list: readonly { page: string }[]) => list.map((e) => e.page);

describe('the order of the menu (V894)', () => {
  it('is the starting one while nobody has chosen, or when the setting has not arrived yet', () => {
    expect(keys(navFor(me(undefined)))).toEqual(START);
    expect(keys(navFor(me([])))).toEqual(START);
  });

  it('is the chosen one in the menu and in More, with Settings still last for an admin', () => {
    expect(keys(navFor(me(ORDER)))).toEqual(ORDER);
    expect(keys(menuFor(me(ORDER, [], true)))).toEqual([...ORDER, 'settings']);
    expect(keys(barFor(me(ORDER, [], true)).rest)).toEqual(['reports', 'kpis', 'overview', 'pipeline', 'settings']);
    expect(keys(reachableFor(me(ORDER)))[0]).toBe('reports');
  });

  it('leaves the phone bar as it is', () => {
    expect(keys(barFor(me(ORDER)).bar)).toEqual(['my_day', 'tasks', 'clients', 'finance']);
  });

  it('never opens or closes a page for anyone, whichever pages are open', () => {
    for (let set = 0; set < 2 ** main.length; set += 7) {
      const closed = main.filter((_, i) => set & (2 ** i));
      const now = keys(menuFor(me(ORDER, closed))).sort();
      const before = keys(menuFor(me([], closed))).sort();
      if (now.join() !== before.join()) expect(now).toEqual(before);
    }
  });

  it('puts a page that lost the one above it in that page’s place', () => {
    expect(keys(navFor(me(ORDER, ['finance']))).slice(0, 3)).toEqual(['reports', 'codes', 'my_day']);
  });

  it('keeps every page once when the order names an unknown page, one twice, or misses some', () => {
    const odd = inChosenOrder(['gone', 'reports', 'reports', 'tasks']);
    expect(odd).toHaveLength(NAV_ENTRIES.length);
    expect(new Set(odd.map((e) => e.key)).size).toBe(NAV_ENTRIES.length);
    // a page the order does not name follows the one declared before it
    expect(keys(odd.filter((e) => !e.tabOf))).toEqual([
      'my_day',
      'overview',
      'reports',
      'tasks',
      'clients',
      'pipeline',
      'finance',
      'kpis',
    ]);
  });
});
