// Tracker rows 49 and 71 (V820, V821) · A sale that only carries a discount code has no use to remove, and a total typed
// over lines that add up to something else is refused on the form. Each sabotage takes one of those back; the test named
// must go red for it. The one rule for a code's sales has its own five in supabase/tests/sabotage (sql:CODE-06).
const FORM = 'src/modules/finance/invoice-form.ts';
const SCREEN = 'src/modules/finance/screens/NewInvoice.tsx';
const CODES = 'src/modules/codes/screens/CodesScreen.tsx';
const ENTRY = 'unit:tests/unit/finance/landing-63-finance-entry-integrity.test.tsx';
const ROWS = 'unit:tests/unit/codes/landing-32-an-admin-excludes-and-includes-a-row.test.tsx';

export const sabotages = [
  {
    name: 'l100-a-total-that-is-not-its-lines-is-saved',
    breaks: [ENTRY],
    expect: '> and is refused when it is saved; left empty, or equal, it is not (V821)',
    edits: [
      {
        file: FORM,
        find: 'else if (!mayDiffer && draftSums(d, lists).totalDiffers)',
        replace: 'else if (mayDiffer && draftSums(d, lists).totalDiffers)',
      },
    ],
  },
  {
    name: 'l100-an-old-total-blocks-every-edit',
    breaks: [ENTRY],
    expect:
      '> an edit that leaves the total and the lines alone is not refused for them; one that changes either is (V821)',
    edits: [
      { file: FORM, find: "  if (source === 'import') return true;\n", replace: '  if (source) return false;\n' },
    ],
  },
  {
    name: 'l100-the-refusal-stays-once-the-lines-agree',
    breaks: [ENTRY],
    expect: "> a total of 500 over a line of 700 stops the save in the total's box, until the two agree (en, V821)",
    edits: [
      {
        file: SCREEN,
        find: "if (!key || (key === 'notLines' && !sums.totalDiffers)) return undefined;",
        replace: 'if (!key) return undefined;',
      },
    ],
  },
  {
    name: 'l100-a-carried-code-offers-a-use-to-remove',
    breaks: [ROWS],
    expect: '> is a counted row with no discount and no use to remove (en)',
    edits: [
      {
        file: CODES,
        find: '                          {l.use_id ? (\n',
        replace: '                          {rowId ? (\n',
      },
    ],
  },
];
