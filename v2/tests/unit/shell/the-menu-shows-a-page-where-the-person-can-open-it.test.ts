/**
 * The menu rule (V238, replacing V217's work/manage tiers): a page is in the menu where the person's access opens it
 * (any level above none), whatever their role, and nowhere else; Suppliers is a tab of Partners, never an entry while
 * Partners is open; Settings is the admin's alone, at the foot; the phone bar is the first four and More, with no More for
 * a Viewer whose four fill it. Ctrl K's pages are the same list. A page whose screen is not built is in none of them
 * (QA3-002); every main page is built since Landing 78, so that is proven on a made-up one. Every person and level is
 * made up. Sabotage: tests/sabotage/nav-access.mjs "menu-ignores-the-access-list", "menu-shows-unbuilt-pages";
 * landing-77.mjs; landing-78.mjs; landing-98-menu.mjs.
 * Reports is built now (its monthly summary is live), so it is in the menu where access opens it.
 */
import { describe, expect, it } from 'vitest';
import type { Me } from '../../../src/core/auth/me';
import {
  barFor,
  currentOf,
  entriesOf,
  groupOf,
  menuFor,
  NAV_ENTRIES,
  navFor,
  parentOf,
  reachableFor,
} from '../../../src/ui/shell/nav';

const ALL = ['my_day', 'tasks', 'clients', 'suppliers_partners', 'pipeline', 'overview', 'projects', 'finance'].concat([
  'codes',
  'career',
  'kpis',
  'reports',
  'appraisal',
  'activity',
]);

function me(role: string, levels: Record<string, string>, isAdmin = false): Me {
  return {
    person: { role: { id: 'r', key: role, name_en: role, name_ar: null, is_admin: isAdmin } },
    levels,
  } as unknown as Me;
}

const everywhere = (level: string, but: Record<string, string> = {}) =>
  Object.fromEntries(ALL.map((k) => [k, but[k] ?? level]));
const keys = (m: Me) => navFor(m).map((e) => e.page);

describe('the menu (V238)', () => {
  it('shows a member every page their access opens, in order — Finance and KPIs included', () => {
    const member = me('member', everywhere('own', { pipeline: 'none', overview: 'none', activity: 'none' }));
    expect(keys(member)).toEqual(['my_day', 'tasks', 'clients', 'finance', 'kpis', 'reports']);
  });

  it('shows no page the access closes, whatever the role', () => {
    const closed = everywhere('full', { finance: 'none', kpis: 'none', pipeline: 'none' });
    expect(keys(me('head', closed))).not.toContain('finance');
    expect(keys(me('head', closed))).not.toContain('kpis');
    expect(keys(me('head', closed))).not.toContain('pipeline');
    expect(keys(me('head', closed))).toContain('tasks');
  });

  it('follows the level, not the role: a member with Activity gets it, a head without it does not', () => {
    expect(keys(me('member', everywhere('own', { overview: 'none', activity: 'view' })))).toContain('activity');
    expect(keys(me('head', everywhere('full', { overview: 'none', activity: 'none' })))).not.toContain('activity');
  });

  it('gives a manager the eight pages of the menu, and the pages under them from there (V803)', () => {
    const manager = me('manager', everywhere('full', { overview: 'view', activity: 'view' }));
    expect(keys(manager)).toEqual(['my_day', 'overview', 'tasks', 'clients', 'pipeline', 'finance', 'kpis', 'reports']);
    expect(groupOf(manager, 'tasks').map((e) => e.page)).toEqual(['projects']);
    expect(groupOf(manager, 'finance').map((e) => e.page)).toEqual(['codes']);
    expect(groupOf(manager, 'kpis').map((e) => e.page)).toEqual(['career', 'appraisal']);
    expect(groupOf(manager, 'overview').map((e) => e.page)).toEqual(['activity']);
  });

  it('keeps every menu to nine entries, Settings included, and leaves no open page without a way in (V633, V803)', () => {
    const main = [...new Set(NAV_ENTRIES.map((e) => e.page))];
    // an admin opens everything, whatever is typed (V97); anyone else may have any set of pages, and no Settings
    expect(menuFor(me('admin', everywhere('full'), true))).toHaveLength(9);
    for (let set = 0; set < 2 ** main.length; set++) {
      const levels = Object.fromEntries(main.map((p, i) => [p, set & (2 ** i) ? 'view' : 'none']));
      const person = me('member', levels);
      const menu = menuFor(person);
      if (menu.length > 9) expect(menu.map((e) => e.page)).toHaveLength(9);
      const inOrUnder = new Set(menu.flatMap((e) => [e.page, ...groupOf(person, e.page).map((g) => g.page)]));
      const lost = main.filter((p) => levels[p] === 'view' && !inOrUnder.has(p));
      if (lost.length) expect(lost).toEqual([]);
    }
  });

  it('gives a page its own entry when the page it stands under is closed, and then it leads nowhere up (V803)', () => {
    const noTasks = me('viewer', everywhere('view', { tasks: 'none' }));
    expect(keys(noTasks)).toContain('projects');
    expect(parentOf(noTasks, 'projects')).toBeNull();
    // and on the phone it still leaves the bar to Finance (V709)
    expect(barFor(noTasks).bar.map((e) => e.page)).toEqual(['my_day', 'clients', 'finance', 'kpis']);
    expect(parentOf(me('viewer', everywhere('view')), 'projects')?.page).toBe('tasks');
  });

  it('lights the entry a page stands under, and calls only the page itself the page on screen (V803)', () => {
    const entry = (page: string) => NAV_ENTRIES.find((e) => e.page === page)!;
    expect(currentOf(entry('tasks'), '/projects/12', null)).toBe('true');
    expect(currentOf(entry('tasks'), '/tasks', null)).toBe('page');
    expect(currentOf(entry('finance'), '/projects', null)).toBeUndefined();
    expect(currentOf(entry('overview'), '/activity', null)).toBe('true');
  });

  it('never shows a page whose screen is not built, in the one list the menu, the bar, More and Ctrl K are cut from (QA3-002)', () => {
    const page = (key: string, built: boolean) => ({
      key,
      route: `/${key}`,
      label: 'nav.tasks',
      nav: { group: 'main' as const, order: 1, tier: 'work' as const },
      built,
    });
    const made = entriesOf([{ pages: [page('made_up', true), page('made_up_unbuilt', false)] }] as never);
    expect(made.map((e) => e.page)).toEqual(['made_up']);
    // and every list a person is shown comes from it, whatever their role
    for (const [role, admin] of [
      ['admin', true],
      ['head', false],
      ['manager', false],
      ['member', false],
      ['viewer', false],
    ] as const) {
      const m = me(role, everywhere('full'), admin);
      const { bar, rest } = barFor(m);
      const known = new Set([...NAV_ENTRIES.map((e) => e.key), 'settings']);
      for (const list of [navFor(m), menuFor(m), [...bar, ...rest]])
        expect(
          list.map((e) => e.key).filter((k) => !known.has(k)),
          role,
        ).toEqual([]);
    }
  });

  it('puts Settings at the foot for an admin and nowhere else', () => {
    const levels = everywhere('full');
    expect(barFor(me('admin', levels, true)).rest.at(-1)?.key).toBe('settings');
    expect(menuFor(me('admin', levels, true)).at(-1)?.key).toBe('settings');
    for (const role of ['head', 'manager', 'member', 'viewer'])
      expect(menuFor(me(role, levels)).map((e) => e.key)).not.toContain('settings');
  });

  it('gives a viewer what their access opens and no More when four fill the bar', () => {
    const viewer = me(
      'viewer',
      everywhere('view', { tasks: 'none', pipeline: 'none', appraisal: 'none', overview: 'none' }),
    );
    expect(keys(viewer)).toEqual(['my_day', 'clients', 'projects', 'finance', 'kpis', 'reports', 'activity']);
    expect(barFor(viewer).more).toBe(true);
    const small = me('viewer', everywhere('none', { my_day: 'view', clients: 'view', finance: 'view', kpis: 'view' }));
    expect(barFor(small)).toMatchObject({ rest: [], more: false });
  });

  it('keeps the Overview out of the phone bar while four other pages fill it, and first in More (V710)', () => {
    const { bar, rest } = barFor(me('member', everywhere('own')));
    expect(bar.map((e) => e.page)).toEqual(['my_day', 'tasks', 'clients', 'finance']);
    expect(rest.slice(0, 3).map((e) => e.page)).toEqual(['overview', 'pipeline', 'kpis']);
    const few = me('viewer', everywhere('none', { my_day: 'view', overview: 'view', clients: 'view' }));
    expect(
      barFor(few).bar.map((e) => e.page),
      'it takes a free place',
    ).toEqual(['my_day', 'overview', 'clients']);
  });

  it('the bar, More and Ctrl K are cut from the same list', () => {
    const member = me('member', everywhere('own', { pipeline: 'none', overview: 'none', activity: 'none' }));
    const { bar, rest } = barFor(member);
    expect([...bar, ...rest].map((e) => e.key).sort()).toEqual(
      menuFor(member)
        .map((e) => e.key)
        .sort(),
    );
    expect(bar.map((e) => e.page)).toEqual(['my_day', 'tasks', 'clients', 'finance']);
    expect(rest[0]?.page).toBe('kpis');
    expect(reachableFor(member).map((e) => e.page)).toEqual(expect.arrayContaining(keys(member)));
  });

  it('never puts Suppliers in the menu while Partners is open: it is the second tab of Partners', () => {
    expect(keys(me('admin', everywhere('full'), true))).not.toContain('suppliers_partners');
  });

  it('gives Suppliers its own door to a person who cannot open Partners', () => {
    expect(keys(me('member', everywhere('own', { clients: 'none' })))).toContain('suppliers_partners');
  });

  it('shows nobody a page at none', () => {
    expect(keys(me('head', everywhere('none')))).toEqual([]);
  });
});
