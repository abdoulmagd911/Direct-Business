// Landing 67 in the browser: Apply keeps the Ledger tab in the address, and the table under the ledger adds up the
// ledger's own view. Each sabotage takes one back; the spec must go red with its own words.
const SECTION = 'src/modules/finance/screens/FinanceLedgerSection.tsx';
const E2E = 'e2e:tests/e2e/landing-67-finance-reading-screens.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l67-apply-drops-the-tab',
    breaks: [E2E],
    expect: 'the address keeps the Ledger tab',
    edits: [{ file: SECTION, find: "    q.set('tab', 'ledger');\n", replace: '' }],
  },
  {
    name: 'e2e-l67-is-it-counted-ignores-the-filter',
    breaks: [E2E],
    expect: 'the table under the ledger says it is the same view',
    edits: [
      {
        file: SECTION,
        find: '        <CountedTable from={ask.from} to={ask.to} ready={ready} filter={initial} />',
        replace: '        <CountedTable from={ask.from} to={ask.to} ready={ready} />',
      },
    ],
  },
];
