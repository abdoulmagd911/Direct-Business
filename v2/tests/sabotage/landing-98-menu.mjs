// Landing 98 (V803) — the menu holds nine entries at most, and every page under another one is reached from it.
const MENU = 'unit:tests/unit/shell/the-menu-shows-a-page-where-the-person-can-open-it.test.ts';
const E2E = 'e2e:tests/e2e/landing-98-menu.spec.ts';
const NAV = 'src/ui/shell/nav.ts';

export const sabotages = [
  {
    name: 'l98-a-page-under-another-goes-back-into-the-menu',
    breaks: [MENU],
    expect: 'keeps every menu to nine entries',
    edits: [{ file: 'src/modules/codes/module.ts', find: ", tabOf: 'finance' }", replace: ' }' }],
  },
  {
    name: 'l98-a-page-is-lost-when-the-one-above-it-is-closed',
    breaks: [MENU],
    expect: 'gives a page its own entry when the page it stands under is closed',
    edits: [
      {
        file: NAV,
        find: 'return canSee(me, e.page) && !(e.tabOf && canSee(me, e.tabOf));',
        replace: 'return canSee(me, e.page) && !e.tabOf;',
      },
    ],
  },
  {
    name: 'l98-no-entry-is-lit-on-a-page-under-another',
    breaks: [MENU],
    expect: 'lights the entry a page stands under',
    edits: [
      { file: NAV, find: "return under ? 'true' : undefined;", replace: 'return under ? undefined : undefined;' },
    ],
  },
  {
    name: 'l98-a-button-to-a-page-the-person-cannot-open',
    breaks: [E2E],
    expect: 'a person set to None on Appraisal',
    edits: [
      {
        file: NAV,
        find: 'return NAV_ENTRIES.filter((e) => e.tabOf === page && canSee(me, e.page));',
        replace: 'return NAV_ENTRIES.filter((e) => e.tabOf === page && me);',
      },
    ],
  },
  {
    name: 'l98-finance-has-no-way-to-discount-codes',
    breaks: [E2E],
    expect: 'every page under another one',
    edits: [
      {
        file: 'src/modules/finance/screens/FinanceOverview.tsx',
        find: '<PageDoors of="finance" />',
        replace: '',
      },
    ],
  },
  {
    name: 'l98-a-chosen-start-page-under-another-is-forgotten',
    breaks: [E2E],
    expect: 'a start page that stands under another one',
    edits: [
      {
        file: 'src/app/(app)/[[...path]]/page.tsx',
        find: 'const entries = openTo(me);',
        replace: 'const entries = openTo(me).filter((e) => !e.tabOf);',
      },
    ],
  },
];
