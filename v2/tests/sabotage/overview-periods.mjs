// V890 — the period of the Overview's two blocks of figures. The database half: supabase/tests/overview/OVW-04.
const UNIT = 'unit:tests/unit/overview/each-block-of-figures-reads-its-own-period.test.ts';
const READ = 'src/modules/overview/read.ts';

export const sabotages = [
  {
    name: 'overview-finance-forgets-its-chosen-period',
    breaks: [UNIT],
    expect: 'is the one chosen for each block, up to today',
    edits: [
      {
        file: READ,
        find: "periodAsk({ period: b.period ?? 'mtd' }, today)",
        replace: "periodAsk({ period: 'mtd' }, today)",
      },
    ],
  },
  {
    name: 'overview-finance-moves-by-itself',
    breaks: [UNIT],
    expect: 'is this month for Finance and this year for the department figures where nobody chose one',
    edits: [{ file: READ, find: "period: b.period ?? 'mtd'", replace: "period: b.period ?? 'ytd'" }],
  },
  {
    name: 'e2e-overview-the-period-is-not-saved-from-its-window',
    breaks: ['e2e:tests/e2e/the-overviews-figures-show-the-period-chosen.spec.ts'],
    expect: 'a block of figures shows the period chosen for it',
    edits: [{ file: 'src/modules/overview/screens/Arrange.tsx', find: 'rows: n, period })', replace: 'rows: n })' }],
  },
];
