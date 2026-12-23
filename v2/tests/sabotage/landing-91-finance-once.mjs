// Landing 91 (Finance): one document counts once whichever door it comes through (V544), and a status seen before its
// invoice is remembered (V546); what a file says of an invoice and an expense is kept (V547). Each sabotage takes back one promise, and the test named must go red for it.
const APPLY = 'src/modules/imports/apply.ts';
const ELSEWHERE = 'src/modules/imports/elsewhere.ts';
const CHECKS = 'src/modules/finance/checks.ts';
const STATUS = 'unit:tests/unit/imports/landing-87-an-invoice-cancelled-after-it-was-paid-stops-counting.test.ts';
const ONE = 'unit:tests/unit/imports/landing-87-one-invoice-sits-under-one-organisation.test.ts';
const AGREES = 'unit:tests/unit/finance/landing-47-finance-agrees-with-itself-what-is-owed-and-what-is-held.test.tsx';
const NORMALISE = 'src/modules/imports/normalise.ts';
const KEPT = 'unit:tests/unit/imports/landing-91-the-import-keeps-what-the-file-says.test.ts';
const WHOLE = 'src/modules/imports/whole.ts';
const COMPANY = 'unit:tests/unit/imports/landing-91-a-file-of-the-whole-company.test.ts';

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
  {
    name: 'an-invoice-is-sent-without-its-lines',
    breaks: [KEPT],
    expect: 'sends the customer, client number, branch, salesman and every line with its product',
    edits: [{ file: APPLY, find: 'items: record.items,', replace: 'items: [],' }],
  },
  {
    name: 'an-invoice-read-twice-has-its-lines-twice',
    breaks: [KEPT],
    expect: 'reads an invoice the file carries twice as one, with its lines once',
    edits: [{ file: NORMALISE, find: 'if (copies < 2) return items;', replace: 'if (copies) return items;' }],
  },
  {
    name: 'an-expense-is-sent-without-its-supplier',
    breaks: [KEPT],
    expect: 'sends each approved line with its supplier, reference and people',
    edits: [{ file: NORMALISE, find: "supplier: read.get(row, 'Merchant'),", replace: '' }],
  },
  {
    name: 'a-row-with-no-organisation-is-left-out-quietly',
    breaks: [COMPANY],
    expect: 'never leaves a row out quietly: an answer that misses one is a failed read',
    edits: [{ file: WHOLE, find: 'if (!p) return null;', replace: 'if (!p) continue;' }],
  },
  {
    name: 'an-invoice-of-two-clients-goes-to-the-first',
    breaks: [COMPANY],
    expect: 'says when the file gives one invoice to two organisations, and imports neither',
    edits: [{ file: WHOLE, find: 'r.client_ids.length > 1', replace: 'r.client_ids.length > 9' }],
  },
  {
    name: 'a-row-with-no-organisation-does-not-say-why',
    breaks: [COMPANY],
    expect: 'gives each organisation its rows, and holds the rest with why',
    edits: [{ file: WHOLE, find: "client_unknown: 'org_client_unknown',", replace: '' }],
  },
  {
    name: 'a-whole-company-file-skips-the-look-elsewhere',
    breaks: [COMPANY],
    expect: 'holds a row another organisation has, as its own import does',
    edits: [{ file: WHOLE, find: 'if (toCheck.length > 0) {', replace: 'if (toCheck.length < 0) {' }],
  },
  {
    name: 'one-refused-organisation-is-not-said',
    breaks: [COMPANY],
    expect: 'goes on past one that is refused, and says which',
    edits: [
      { file: WHOLE, find: 'out.failed.push({ organisation: plan.organisation, error });', replace: 'void error;' },
    ],
  },
];
