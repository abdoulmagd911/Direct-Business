// Landing 93 (V549, V597, V598): a real month from Direct Payments' own files. Each sabotage takes back one promise, and the
// test named must go red for it.
const REAL = 'unit:tests/unit/imports/landing-93-a-real-month-in-the-real-layout.test.ts';
const SCREEN = 'unit:tests/unit/finance/landing-93-a-name-is-ticked-before-its-rows-are-imported.test.tsx';
const NORMALISE = 'src/modules/imports/normalise.ts';
const PREVIEW = 'src/modules/imports/preview.ts';
const WHOLE = 'src/modules/imports/whole.ts';
const CHECKS = 'src/modules/finance/checks.ts';

export const sabotages = [
  {
    name: 'the-line-above-the-items-is-held',
    breaks: [REAL],
    expect: 'passes over the line above the items without holding it',
    edits: [{ file: NORMALISE, find: "if (type === 'group') return;", replace: '' }],
  },
  {
    name: 'an-unpaid-invoice-is-dropped-by-the-import',
    breaks: [REAL],
    expect: 'is read as owed, not as paid',
    edits: [{ file: NORMALISE, find: '} else if (verdict.owed) {', replace: '} else if (verdict.owed && !verdict) {' }],
  },
  {
    name: 'an-unpaid-invoice-is-read-as-paid',
    breaks: [REAL],
    expect: 'is read as owed, not as paid',
    edits: [
      {
        file: NORMALISE,
        find: '} else if (verdict.owed) {',
        replace: '} else if (verdict.owed) {\n      record.fully_paid = true;',
      },
    ],
  },
  {
    name: 'a-part-paid-invoice-is-owed-whole',
    breaks: [REAL],
    expect: 'a draft, a cancelled one and a part-paid one are still held',
    edits: [
      { file: 'src/modules/imports/paid.ts', find: "  'overdue',\n", replace: "  'overdue',\n  'partially paid',\n" },
    ],
  },
  {
    name: 'a-cancelled-own-row-is-not-said',
    breaks: [REAL],
    expect: 'a stored sale whose own row arrives cancelled',
    edits: [{ file: PREVIEW, find: 'if (stops) {', replace: 'if (stops && !own) {' }],
  },
  {
    name: 'a-cancelled-billing-invoice-is-said-to-take-its-sales',
    breaks: [REAL],
    expect: 'not a sale that its own row still says is paid',
    edits: [{ file: PREVIEW, find: 'ownRow(e.transaction_ref)?.fully_paid)', replace: '!e)' }],
  },
  {
    name: 'an-email-is-kept-with-the-record',
    breaks: [REAL],
    expect: 'keeps an email out of every record and of what is sent to be stored',
    edits: [
      {
        file: NORMALISE,
        find: 'record.customer = group.customer;',
        replace: 'record.customer = `${group.customer} ${emails.get(group.rowNos[0]!)}`;',
      },
    ],
  },
  {
    name: 'a-name-places-its-rows-without-a-yes',
    breaks: [REAL, SCREEN],
    expect: 'never places a row by a name nobody said yes to',
    edits: [{ file: WHOLE, find: 'if (agreed.has(key)) {', replace: 'if (key) {' }],
  },
  {
    name: 'a-billing-invoice-is-added-to-the-sales-it-bills',
    breaks: [REAL],
    expect: 'does not add a billing invoice to the sales it bills',
    edits: [{ file: WHOLE, find: '!billing.has(r.invoice_ref)', replace: 'billing' }],
  },
  {
    name: 'an-excel-file-is-read-as-text',
    breaks: [REAL],
    expect: 'is read like a CSV, from the sheet whose headings are known',
    edits: [
      {
        file: 'src/modules/finance/read-export.ts',
        find: '.test(file.name)) return',
        replace: '.test(file.name) || file) return',
      },
    ],
  },
  {
    name: 'a-date-excel-keeps-as-days-is-lost',
    breaks: [REAL],
    expect: 'reads a date Excel keeps as a number of days',
    edits: [{ file: 'src/modules/imports/money.ts', find: 'if (!/^[3-7]', replace: 'if (!/^[89]' }],
  },
  {
    name: 'a-sale-that-may-count-twice-is-not-read',
    breaks: [SCREEN],
    expect: 'a sale that may be counted twice is a gap, never an agreement',
    edits: [{ file: CHECKS, find: "'counted_twice', 'maybe_twice'];", replace: "'counted_twice'];" }],
  },
  {
    name: 'an-expense-left-out-is-not-listed',
    breaks: [SCREEN],
    expect: 'lists the expenses left out, with why',
    edits: [{ file: CHECKS, find: "  'cost_no_sale',\n", replace: '' }],
  },
];
