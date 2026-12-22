// Landing 66 (the review of 2 Dec) — partner records and the discount codes page, on the real stack. Each sabotage
// takes one fix back and the browser test must go red for it. The rules themselves: tests/sabotage/landing-66.mjs;
// the database: CON-01, SIDE-03, CODE-04.
const EDIT = 'src/modules/partners/screens/record/EditPartnerDialog.tsx';
const SIDE = 'src/modules/partners/screens/record/SideDialogs.tsx';
const LIST = 'src/modules/partners/screens/PartnersList.tsx';
const TABS = 'src/modules/partners/screens/record/CompanyTabs.tsx';
const LINKS = 'src/modules/codes/links.ts';
const E2E = 'e2e:tests/e2e/landing-66-partner-records-and-codes.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l66-a-name-with-company-blocks-save',
    breaks: [E2E],
    expect: 'Save is on for a name with "Company" in it',
    edits: [
      {
        file: EDIT,
        find: '            disabled={!String(f.trade_name_en).trim()}',
        replace: '            disabled={/compan/i.test(String(f.trade_name_en)) || !String(f.trade_name_en).trim()}',
      },
    ],
  },
  {
    name: 'e2e-l66-the-tier-box-has-no-none',
    breaks: [E2E],
    // the browser finds no "None" to press
    expect: "getByRole('option', { name: 'None', exact: true })",
    edits: [{ file: SIDE, find: "                  { value: NO_TIER, label: t('common.none') },\n", replace: '' }],
  },
  {
    name: 'e2e-l66-the-sort-is-lost-on-back',
    breaks: [E2E],
    expect: 'the sort is written into the address',
    edits: [
      {
        file: LIST,
        find: "    window.history.replaceState(window.history.state, '', addressOf(base, { ...filters, sort: sortText(next) }));\n",
        replace: '',
      },
    ],
  },
  {
    name: 'e2e-l66-a-supplier-record-says-partner-files',
    breaks: [E2E],
    expect: 'a supplier record says Supplier files',
    edits: [
      {
        file: TABS,
        find: '      title={t(`partners.companyFiles.titleBySide.${side}`)}',
        replace: "      title={t('partners.companyFiles.titleBySide.client')}",
      },
    ],
  },
  {
    name: 'e2e-l66-the-code-link-opens-the-overview',
    breaks: [E2E],
    expect: 'toHaveAttribute',
    edits: [{ file: LINKS, find: "  q.set('tab', 'ledger');\n", replace: '' }],
  },
];
