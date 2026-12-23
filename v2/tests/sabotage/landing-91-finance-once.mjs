// Landing 91 (Finance): one document counts once whichever door it comes through (V544), and a status seen before its
// invoice is remembered (V546). Each sabotage takes back one promise, and the test named must go red for it.
const APPLY = 'src/modules/imports/apply.ts';
const ELSEWHERE = 'src/modules/imports/elsewhere.ts';
const CHECKS = 'src/modules/finance/checks.ts';
const STATUS = 'unit:tests/unit/imports/landing-87-an-invoice-cancelled-after-it-was-paid-stops-counting.test.ts';
const ONE = 'unit:tests/unit/imports/landing-87-one-invoice-sits-under-one-organisation.test.ts';
const AGREES = 'unit:tests/unit/finance/landing-47-finance-agrees-with-itself-what-is-owed-and-what-is-held.test.tsx';

export const sabotages = [
  {
    name: 'a-status-seen-first-is-not-sent',
    breaks: [STATUS],
    expect: 'is held when the invoice was never stored, and its status travels so an older file is told',
    edits: [{ file: APPLY, find: "h.row?.kind === 'invoice' && h.row.status_at !== null", replace: 'false && h.row' }],
  },
  {
    name: 'a-newer-status-is-read-as-another-organisation',
    breaks: [ONE],
    expect: 'holds an invoice a newer file already said is cancelled, with that status',
    edits: [
      { file: ELSEWHERE, find: 'const why: Why = f.newer_status', replace: 'const why: Why = f.newer_status && !f' },
    ],
  },
  {
    name: 'a-number-counted-twice-is-not-shown',
    breaks: [AGREES],
    expect: 'names a number that counts more than once',
    edits: [{ file: CHECKS, find: "'organisations', 'counted_twice'];", replace: "'organisations'];" }],
  },
];
