// The Finance walk of 31 Dec (V854 to V857), the screens' part: a sale paid after its month was closed that reads as unpaid in
// the Ledger or whose mark is lost on the way, and a number that counts twice and is missing from the Overview's strip.
// The database's part: supabase/tests/sabotage/, breaking FCL-11 and LED-02.
const LISTS = 'unit:tests/unit/finance/landing-37-the-ledger-lists-what-is-not-yet-counted.test.tsx';
const STRIP = 'unit:tests/unit/finance/landing-81-what-needs-attention-counts-every-row-with-no-partner.test.ts';
const SAYS = 'a sale paid after its month was closed says so';

export const sabotages = [
  {
    name: 'a-late-paid-sale-reads-not-counted-yet',
    breaks: [LISTS],
    expect: SAYS,
    edits: [
      {
        file: 'src/modules/finance/screens/FinanceReport.tsx',
        find: "t(r.late_paid ? 'finance.ledger.paidAfterClose' : 'finance.ledger.notYetCountedPill')",
        replace: "t('finance.ledger.notYetCountedPill')",
      },
    ],
  },
  {
    name: 'a-late-paid-mark-is-lost-in-the-mapper',
    breaks: [LISTS],
    expect: SAYS,
    edits: [
      {
        file: 'src/modules/finance/screens/ledger-report.ts',
        find: 'late_paid: n.late_paid === true,',
        replace: 'late_paid: false,',
      },
    ],
  },
  {
    name: 'the-strip-leaves-out-a-number-counted-twice',
    breaks: [STRIP],
    expect: 'counts a number that counts more than once among the checks that fail',
    edits: [
      {
        file: 'src/modules/finance/figures.ts',
        find: "n('checks_failed') + n('counted_twice')",
        replace: "n('checks_failed')",
      },
    ],
  },
  {
    name: 'short-receipts-read-as-a-small-difference',
    breaks: ['unit:tests/unit/finance/landing-93-a-name-is-ticked-before-its-rows-are-imported.test.tsx'],
    expect: 'receipts that add up to less are something to look at',
    edits: [
      {
        file: 'src/modules/finance/checks.ts',
        find: "kind === 'maybe_twice' || kind === 'receipts_short'",
        replace: "kind === 'maybe_twice'",
      },
    ],
  },
];
