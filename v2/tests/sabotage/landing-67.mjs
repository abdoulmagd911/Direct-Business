// Landing 67 (the fix plan of 2 Dec 2026: A6, A7, A8 and the spaces) · the Finance reading screens: the Ledger's filter
// keeps its tab in the address and refuses a Client ID that is no number; "Is it counted?" is asked for the ledger's
// own view; the table by partner is headed Income by partner; a card's title and its source are apart as text. Each
// sabotage takes one of those back; the test named must go red for it.
const SECTION = 'src/modules/finance/screens/FinanceLedgerSection.tsx';
const COUNTED = 'src/modules/finance/screens/CountedTable.tsx';
const PARTS = 'src/modules/finance/screens/parts.tsx';
const LEDGER = 'src/modules/finance/ledger.ts';
const UNIT = 'unit:tests/unit/finance/landing-67-the-finance-reading-screens.test.tsx';

export const sabotages = [
  {
    name: 'l67-apply-drops-the-tab',
    breaks: [UNIT],
    expect: '> Apply sends the Client ID and keeps the Ledger tab in the address',
    edits: [{ file: SECTION, find: "    q.set('tab', 'ledger');\n", replace: '' }],
  },
  {
    name: 'l67-a-client-id-of-words-is-applied',
    breaks: [UNIT],
    expect: '> text with no digit is said under the box and is not applied',
    edits: [
      {
        file: SECTION,
        find: '                if (!clientIdIsNumber(clientId)) {',
        replace: "                if (!clientIdIsNumber(clientId) && clientId === '') {",
      },
    ],
  },
  {
    name: 'l67-only-zeros-is-a-client-id',
    breaks: [UNIT],
    expect: '> a Client ID is a number: an empty box is no filter, text with no digit is not one',
    edits: [
      { file: LEDGER, find: '/[1-9\\u0661-\\u0669\\u06F1-\\u06F9]/.test(typed)', replace: '/[0-9]/.test(typed)' },
    ],
  },
  {
    name: 'l67-is-it-counted-ignores-the-filter',
    breaks: [UNIT],
    expect: '> under a filter it reads the filtered table with the ledger’s own filters, and says so',
    edits: [{ file: COUNTED, find: '  const read = filtered ? view : whole;', replace: '  const read = whole;' }],
  },
  {
    name: 'l67-is-it-counted-is-asked-twice',
    breaks: [UNIT],
    expect: '> with no filter it reads the table it always read, once',
    edits: [{ file: COUNTED, find: '    ready && filtered,', replace: '    ready,' }],
  },
  {
    name: 'l67-a-title-runs-into-its-source',
    breaks: [UNIT],
    expect: '> a card’s title and its source are apart as text, not only by a margin',
    edits: [{ file: PARTS, find: "          {source ? ' ' : null}\n", replace: '' }],
  },
  {
    name: 'l67-the-counted-card-does-not-say-its-view',
    breaks: [UNIT],
    expect: '> the counted card says which view it is for',
    edits: [
      {
        file: COUNTED,
        find: "      source={filtered ? t('finance.counted.filtered') : t('finance.unified')}",
        replace: "      source={t('finance.unified')}",
      },
    ],
  },
];
