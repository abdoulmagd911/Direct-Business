// Landing 66 (the review of 2 Dec, findings F-01, F-04 to F-07, F-10 and F-12) · partner records and the discount
// codes page: an organisation named "… Company" is saved like any other, a tier can be taken off, the list keeps its
// sort in the address, a supplier's files are not called a partner's, removing the primary contact says what follows,
// and a code's page links to its invoices and says why each use was recorded. Each sabotage takes one of those back;
// the test named must go red for it.
const EDIT = 'src/modules/partners/screens/record/EditPartnerDialog.tsx';
const NEW = 'src/modules/partners/screens/NewPartnerDialog.tsx';
const SIDE = 'src/modules/partners/screens/record/SideDialogs.tsx';
const TABS = 'src/modules/partners/screens/record/CompanyTabs.tsx';
const LIST = 'src/modules/partners/screens/PartnersList.tsx';
const FILTERS = 'src/modules/partners/list/filters.ts';
const PRIMARY = 'src/modules/partners/primary-contact.ts';
const CODES = 'src/modules/codes/screens/CodesScreen.tsx';
const LINKS = 'src/modules/codes/links.ts';
const RECORD =
  'unit:tests/unit/partners/landing-66-a-seeded-partner-saves-a-tier-comes-off-and-the-list-keeps-its-sort.test.tsx';
const SORT = 'unit:tests/unit/partners/landing-66-the-list-reads-its-sort-from-the-address-and-writes-it-back.test.tsx';
const CODE = 'unit:tests/unit/codes/landing-66-a-code-links-to-its-invoices-and-says-why.test.tsx';

export const sabotages = [
  // ---- F-05
  {
    name: 'l66-a-name-with-company-blocks-save',
    breaks: [RECORD],
    expect: '> Edit opens with Save on and no complaint about the name it came with',
    edits: [
      {
        file: EDIT,
        find: '            disabled={!String(f.trade_name_en).trim()}',
        replace: '            disabled={/compan/i.test(String(f.trade_name_en)) || !String(f.trade_name_en).trim()}',
      },
    ],
  },
  {
    name: 'l66-new-partner-refuses-a-name-with-company',
    breaks: [RECORD],
    expect: '> New partner takes such a name too',
    edits: [
      {
        file: NEW,
        find: '  const ok = f.trade_name_en.trim().length > 0 && !!f.type;',
        replace: '  const ok = !/compan/i.test(f.trade_name_en) && f.trade_name_en.trim().length > 0 && !!f.type;',
      },
    ],
  },
  // ---- F-06
  {
    name: 'l66-the-tier-box-has-no-none',
    breaks: [RECORD],
    expect: '> the side’s tier box offers None first, beside the tiers, and opens on the tier the side has',
    edits: [{ file: SIDE, find: "                  { value: NO_TIER, label: t('common.none') },\n", replace: '' }],
  },
  {
    name: 'l66-none-keeps-the-tier',
    breaks: [RECORD],
    expect: '> choosing None sends an empty tier, which the database clears',
    edits: [
      {
        file: SIDE,
        find: "                onValueChange={(v) => setF({ ...f, tier: v === NO_TIER ? '' : v })}",
        replace: '                onValueChange={(v) => v !== NO_TIER && setF({ ...f, tier: v })}',
      },
    ],
  },
  {
    name: 'l66-new-partner-sends-the-stand-in-tier',
    breaks: [RECORD],
    expect: '> New partner offers None too, and never sends the stand-in value',
    edits: [
      {
        file: NEW,
        find: "                onValueChange={(v) => setF({ ...f, tier: v === NO_TIER ? '' : v })}",
        replace: '                onValueChange={(v) => setF({ ...f, tier: v })}',
      },
    ],
  },
  // ---- F-01
  {
    name: 'l66-the-sort-is-not-in-the-address',
    breaks: [RECORD, SORT],
    // both tests name it: "the list’s sort rides the address", "a press on a column writes the order into the address"
    expect: 'the address',
    edits: [{ file: FILTERS, find: "  if (f.sort) q.set('sort', f.sort);\n", replace: '' }],
  },
  {
    name: 'l66-an-unknown-sort-is-passed-on',
    breaks: [RECORD],
    expect: '> a column the table does not sort by is no order at all, never an error',
    edits: [
      {
        file: FILTERS,
        find: '    sort: sortText(sortingOf(str(q.sort))),',
        replace: '    sort: str(q.sort),',
      },
    ],
  },
  {
    name: 'l66-the-list-forgets-the-sort-in-its-address',
    breaks: [SORT],
    expect: '> ?sort=owner_id.desc: the Responsible column is sorted, Z to A',
    edits: [
      {
        file: LIST,
        find: '  const [sorting, setSortingState] = useState<SortingState>(() => sortingOf(sortInAddress));',
        replace: '  const [sorting, setSortingState] = useState<SortingState>([]);',
      },
    ],
  },
  {
    name: 'l66-a-sort-adds-a-step-to-the-history',
    breaks: [SORT],
    expect: '> replaces the address — no new step in the history — and keeps what else it holds',
    edits: [
      {
        file: LIST,
        find: "    window.history.replaceState(null, '', addressOf(base, { ...filters, sort: sortText(next) }));",
        replace: "    window.history.pushState(null, '', addressOf(base, { ...filters, sort: sortText(next) }));",
      },
    ],
  },
  {
    name: 'l66-the-router-is-not-told-of-the-sort',
    breaks: [SORT],
    expect: '> replaces the address — no new step in the history — and keeps what else it holds',
    edits: [
      {
        file: LIST,
        find: "    window.history.replaceState(null, '', addressOf(base, { ...filters, sort: sortText(next) }));",
        replace:
          "    window.history.replaceState(window.history.state ?? {}, '', addressOf(base, { ...filters, sort: sortText(next) }));",
      },
    ],
  },
  {
    name: 'l66-the-cards-drop-the-sort',
    breaks: [SORT],
    expect: '> the cards’ links carry the order on screen',
    edits: [
      {
        file: LIST,
        find: '          <KpiCards base={base} side={side} filters={filtersNow} counts={counts} />',
        replace: '          <KpiCards base={base} side={side} filters={filters} counts={counts} />',
      },
    ],
  },
  // ---- F-07
  {
    name: 'l66-a-supplier-record-says-partner-files',
    breaks: [RECORD],
    expect: '> says Supplier files on a supplier, Partner files on a partner',
    edits: [
      {
        file: TABS,
        find: '      title={t(`partners.companyFiles.titleBySide.${side}`)}',
        replace: "      title={t('partners.companyFiles.titleBySide.client')}",
      },
    ],
  },
  // ---- F-04
  {
    name: 'l66-removing-the-primary-says-nothing-more',
    breaks: [RECORD],
    expect: '> is a removal of that kind only when the primary goes and another contact stays',
    edits: [
      {
        file: PRIMARY,
        find: '  return it?.is_primary === true && contacts.some((c) => c.id !== removed.id);',
        replace: '  return it?.is_primary === true && contacts.length < 0;',
      },
    ],
  },
  // ---- F-10
  {
    name: 'l66-the-code-link-opens-the-overview',
    breaks: [CODE],
    expect: '> the Ledger tab, filtered to the code, over the days its uses span',
    edits: [{ file: LINKS, find: "  q.set('tab', 'ledger');\n", replace: '' }],
  },
  {
    name: 'l66-the-code-link-is-offered-to-anyone',
    breaks: [CODE],
    expect: '> is not offered to a reader with no level on Finance',
    edits: [
      {
        file: CODES,
        find: '            financeOpen ? (\n              <Link\n                href={codeLedgerHref(detail)}',
        replace: '            detail ? (\n              <Link\n                href={codeLedgerHref(detail)}',
      },
    ],
  },
  // ---- F-12
  {
    name: 'l66-an-invoice-number-is-plain-text',
    breaks: [CODE],
    expect: '> opens the Ledger on the invoice’s own day',
    edits: [
      {
        file: CODES,
        find: '                        {financeOpen ? (\n                          <Link\n                            href={invoiceHrefOf(l)}',
        replace:
          '                        {financeOpen && !l.ref ? (\n                          <Link\n                            href={invoiceHrefOf(l)}',
      },
    ],
  },
  {
    name: 'l66-a-waiting-invoice-points-at-the-counted-rows',
    breaks: [CODE],
    expect: '> a use that is not fully paid yet points at "Not yet counted"; an excluded one at the Ledger’s rows',
    edits: [
      {
        file: LINKS,
        find: '  const waiting = !row.counted && !row.excluded_by;',
        replace: '  const waiting = false && !row.counted;',
      },
    ],
  },
  {
    name: 'l66-a-use-hides-its-reason',
    breaks: [CODE],
    expect: '> a use shows its reason, who recorded it and when',
    edits: [
      {
        file: CODES,
        find: '                        {l.use_id ? reasonLine(useReasons.get(l.use_id)) : null}\n',
        replace: '',
      },
    ],
  },
  {
    name: 'l66-a-partner-hides-its-reason',
    breaks: [CODE],
    expect: '> a partner the code is shown under is a link to its record, with its reason',
    edits: [{ file: CODES, find: '                      {reasonLine(attributionReasons.get(a.id))}\n', replace: '' }],
  },
];
