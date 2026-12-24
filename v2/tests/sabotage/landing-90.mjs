// Landing 90 (V580 to V584): the reading of a file, the match of its columns, its cells and its parts, each broken in
// the code, and the test named goes red for it.
const FILE = 'unit:tests/unit/partners/landing-90-a-file-is-read-as-the-spreadsheet-shows-it.test.ts';
const COLUMNS = 'unit:tests/unit/partners/landing-90-columns-are-matched-in-english-and-arabic.test.ts';
const CELLS = 'unit:tests/unit/partners/landing-90-a-cell-the-app-cannot-use-is-said-never-guessed.test.ts';
const PARTS = 'unit:tests/unit/partners/landing-90-a-long-file-goes-in-by-parts.test.ts';
const at = (f) => `src/modules/partners/load/${f}.ts`;

export const sabotages = [
  {
    // cells are laid side by side, so a blank one moves the rest into the wrong column
    name: 'l90-a-blank-cell-shifts-the-row',
    breaks: [FILE],
    expect: '> reads shared words, plain numbers, formula answers and Arabic, each in its own column',
    edits: [{ file: at('read-file'), find: 'if (ref) column = columnOf(ref);', replace: '' }],
  },
  {
    name: 'l90-every-file-is-cut-at-commas',
    breaks: [FILE],
    expect: '> is cut at the separator it uses, with quoted ones left alone',
    edits: [{ file: at('read-file'), find: 'if (cells > most) [best, most] = [s, cells];', replace: '' }],
  },
  {
    // an ID paper's number would be loaded as a client number
    name: 'l90-an-id-number-is-a-client-number',
    breaks: [COLUMNS],
    expect: '> finds the names, numbers and contact, and leaves the money and the ID papers alone',
    edits: [
      { file: at('columns'), find: "'id type|id number|", replace: "'id type|" },
      { file: at('columns'), find: "    'id|client id|", replace: "    'id|id number|client id|" },
    ],
  },
  {
    name: 'l90-arabic-headings-need-their-exact-letters',
    breaks: [COLUMNS],
    expect: '> اسم الشركه',
    edits: [{ file: at('columns'), find: ".replace(/ة/g, 'ه')", replace: '' }],
  },
  {
    name: 'l90-a-filler-number-is-loaded',
    breaks: [CELLS],
    expect: '> never loads a rounded number, a filler number or a word',
    edits: [{ file: at('rows'), find: "say('placeholder', v);\n      continue;", replace: "say('placeholder', v);" }],
  },
  {
    // a cell of labelled numbers is read as if every line were the commercial registration
    name: 'l90-a-vat-number-is-saved-as-the-cr',
    breaks: [CELLS],
    expect: '> gives the VAT number from its line and never as a CR number',
    edits: [
      {
        file: at('rows'),
        find: 'const l = labelledNumbers(c);',
        replace: 'const l = null as ReturnType<typeof labelledNumbers>;',
      },
    ],
  },
  {
    name: 'l90-a-total-line-is-an-organisation',
    breaks: [CELLS],
    expect: '> a total line and a blank line are not organisations',
    edits: [
      { file: at('rows'), find: "'grand total',", replace: '' },
      { file: at('rows'), find: "  'total',\n", replace: '' },
    ],
  },
  {
    // the part that was not answered is forgotten: it is loaded, but no Undo knows it
    name: 'l90-a-lost-part-is-forgotten',
    breaks: [PARTS],
    expect: '> count a part that was saved although its answer was lost, so the Undo knows it',
    edits: [{ file: at('parts'), find: ', lost: { key, n } });', replace: ' });' }],
  },
  {
    name: 'l90-one-bad-organisation-stops-the-file',
    breaks: [PARTS],
    expect: '> leave out the one organisation the database refuses, and name it',
    edits: [{ file: at('parts'), find: 'if (!opts.refusal(e) ||', replace: 'if (opts.refusal(e) ||' }],
  },
  {
    // a file filled in with the app's own word for a tender loses the kind of client (V826)
    name: 'l90-the-apps-own-word-for-a-tender-is-not-known',
    breaks: [COLUMNS],
    expect: '> a tender, in the word of today or the one before: منافسة',
    edits: [{ file: at('rows'), find: 'منافسه|منافسات|', replace: '' }],
  },
];
