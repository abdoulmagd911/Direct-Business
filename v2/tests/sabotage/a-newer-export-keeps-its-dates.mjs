// V851, V852: the creation date by its newer name, and the columns a figure needs. Each sabotage takes back one promise.
const TEST = 'unit:tests/unit/imports/a-newer-export-keeps-its-dates.test.ts';
const SCREEN = 'unit:tests/unit/finance/landing-93-a-name-is-ticked-before-its-rows-are-imported.test.tsx';
const file = 'src/modules/imports/normalise.ts';
const COLUMNS = 'src/modules/imports/signatures.ts';
const WHOLE = 'src/modules/finance/screens/WholeCompanyImport.tsx';
export const sabotages = [
  {
    name: 'the-newer-name-of-the-creation-date-is-not-known',
    breaks: [TEST],
    expect: 'is the proforma date in a newer file, not the day it was paid',
    edits: [{ file, find: 'group.created = createdOn ? first : second;', replace: 'group.created = first;' }],
  },
  {
    name: 'two-creation-dates-that-differ-are-not-said',
    breaks: [TEST],
    expect: 'is the older name in a file with both, and says so when they differ',
    edits: [{ file, find: 'first !== second', replace: 'first === null' }],
  },
  {
    name: 'a-creation-date-that-cannot-be-read-is-guessed',
    breaks: [TEST],
    expect: 'holds the invoice when it is written and cannot be read',
    edits: [{ file, find: 'if (group.created === null && (createdOn || proforma))', replace: 'if (!group)' }],
  },
  {
    name: 'a-file-without-a-column-its-figures-need-is-read',
    breaks: [TEST],
    expect: 'names the column by both its names',
    edits: [{ file, find: 'if (missing.length > 0) return stop(', replace: 'if (missing.length > 99) return stop(' }],
  },
  {
    name: 'a-file-with-no-creation-date-is-read',
    breaks: [TEST],
    expect: 'names the column by both its names',
    edits: [{ file: COLUMNS, find: "      ['Invoice Create Date', 'Proforma Date'],\n", replace: '' }],
  },
  {
    name: 'a-list-with-no-amount-is-refused',
    breaks: [TEST],
    expect: 'does not stop a transaction list with no amount and no date',
    edits: [
      {
        file: COLUMNS,
        find: 'list without them is read (V852)\n    figureColumns: [],',
        replace: "list without them is read (V852)\n    figureColumns: [['AMOUNT (SAR)']],",
      },
    ],
  },
  {
    name: 'a-file-of-every-organisation-does-not-say-its-missing-column',
    breaks: [SCREEN],
    expect: 'says which column is missing, and shows nothing to confirm',
    edits: [{ file: WHOLE, find: 'if (norm.fileProblem) {', replace: 'if (norm.fileProblem === "") {' }],
  },
  {
    name: 'a-file-of-every-organisation-does-not-say-its-dates-differ',
    breaks: [SCREEN],
    expect: 'says it when the two dates of an invoice differ, with its row',
    edits: [{ file: WHOLE, find: '{reasons(dated)}', replace: '' }],
  },
];
