// V894 — the menu in the order an admin chose. The database half: supabase/tests/settings/MENU-01.
const UNIT = 'unit:tests/unit/shell/the-menu-follows-the-order-an-admin-chose.test.ts';
const NAV = 'src/ui/shell/nav.ts';

export const sabotages = [
  {
    name: 'menu-order-opens-a-closed-page',
    breaks: [UNIT],
    expect: 'never opens or closes a page for anyone',
    edits: [
      {
        file: NAV,
        find: 'return inChosenOrder(me.menu_order).filter((e) => inMenu(me, e));',
        replace:
          'return inChosenOrder(me.menu_order).filter((e) => (me.menu_order?.length ? !e.tabOf : inMenu(me, e)));',
      },
    ],
  },
  {
    name: 'menu-order-moves-the-phone-bar',
    breaks: [UNIT],
    expect: 'leaves the phone bar as it is',
    edits: [{ file: NAV, find: 'menuFor({ ...me, menu_order: [] })', replace: 'menuFor(me)' }],
  },
  {
    name: 'menu-order-sends-an-unnamed-page-to-the-front',
    breaks: [UNIT],
    expect: 'keeps every page once when the order names an unknown page',
    edits: [{ file: NAV, find: 'before = at >= 0 ? at : Math.floor(before) + 0.5;', replace: 'before = at;' }],
  },
  {
    name: 'e2e-menu-order-never-reaches-the-menu',
    breaks: ['e2e:tests/e2e/an-admin-puts-the-menu-in-another-order.alone.spec.ts'],
    expect: 'an admin puts Reports first, for everyone, and back again',
    edits: [
      { file: 'src/app/(app)/layout.tsx', find: 'me={{ ...me, menu_order: app.menu_order }}', replace: 'me={me}' },
    ],
  },
];
