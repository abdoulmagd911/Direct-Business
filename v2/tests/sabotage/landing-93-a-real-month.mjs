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
    breaks: [REAL],
    expect: 'never places a row by a name nobody said yes to',
    edits: [{ file: WHOLE, find: 'if (said.length === 1) {', replace: 'if ((said[0] ??= options[0])) {' }],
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
    edits: [{ file: CHECKS, find: "  'maybe_twice',\n", replace: '' }],
  },
  {
    name: 'an-expense-left-out-is-not-listed',
    breaks: [SCREEN],
    expect: 'lists the expenses and billing invoices left out, with why',
    edits: [{ file: CHECKS, find: "  'cost_no_sale',\n", replace: '' }],
  },
  {
    name: 'a-sale-with-its-own-tax-invoice-is-a-billing-invoice',
    breaks: [REAL],
    expect: 'is told from a sale with a tax invoice of its own, and from a sale with none',
    edits: [{ file: NORMALISE, find: ' && group.branch === null', replace: '' }],
  },
  {
    name: 'a-file-with-no-branch-column-marks-its-invoices',
    breaks: [REAL],
    expect: 'is not guessed in a file without those columns',
    edits: [
      {
        file: NORMALISE,
        find: '? group.taxNo !== null && group.branch === null : null',
        replace: '? group.taxNo !== null && group.branch === null : false',
      },
    ],
  },
  {
    name: 'a-marked-billing-invoice-is-added-to-the-revenue-shown',
    breaks: [REAL],
    expect: 'adds nothing to the revenue shown before Confirm',
    edits: [{ file: WHOLE, find: ' && !r.billing', replace: '' }],
  },
  {
    name: 'a-billing-invoice-cancelled-alone-is-not-said',
    breaks: [REAL],
    expect: 'says so when it alone is cancelled and its sales still count',
    edits: [{ file: PREVIEW, find: "say({ code: 'billing_cancelled',", replace: "void ({ code: 'billing_cancelled'," }],
  },
  {
    name: 'two-organisations-are-ticked-for-one-name',
    breaks: [SCREEN],
    expect: 'lets a person choose between two organisations, one at a time',
    edits: [
      {
        file: 'src/modules/finance/screens/WholeCompanyImport.tsx',
        find: '(s.choice && x.customer === s.customer)',
        replace: '(s.choice && x.key === s.customer)',
      },
    ],
  },
  {
    name: 'an-unpaid-invoice-adds-nothing-and-nobody-says-why',
    breaks: [SCREEN],
    expect: 'says why an unpaid invoice adds no revenue, and calls one row a row',
    edits: [
      {
        file: 'src/modules/finance/screens/WholeCompanyImport.tsx',
        find: "['owed', 'billing',",
        replace: "['billing',",
      },
    ],
  },
  {
    name: 'a-billing-invoice-the-page-held-sends-no-number',
    breaks: ['unit:tests/unit/imports/landing-87-one-invoice-sits-under-one-organisation.test.ts'],
    expect: 'sends the number of a billing invoice it held',
    edits: [
      { file: 'src/modules/imports/apply.ts', find: '...(billing_number ? { billing_number } : {}),', replace: '' },
    ],
  },
];
