// V843: a code's revenue, cost and profit have a place on the Discount codes page with Finance only.
const CODES = 'src/modules/codes/screens/CodesScreen.tsx';
const TEST = 'unit:tests/unit/codes/a-codes-money-has-a-place-with-finance-only.test.tsx';

export const sabotages = [
  {
    name: 'v843-a-codes-page-keeps-its-money-cards',
    breaks: [TEST],
    expect: '> a code’s page has no card and no column for it without Finance',
    edits: [
      {
        file: CODES,
        find: '          {moneyOpen ? (\n            <KpiTile',
        replace: '          {moneyOpen || true ? (\n            <KpiTile',
      },
    ],
  },
  {
    name: 'v843-a-reader-of-finance-loses-a-codes-money',
    breaks: [TEST],
    expect: '> a reader of Finance has every card and column',
    edits: [
      { file: CODES, find: '  moneyOpen = true,\n', replace: '  moneyOpen: _asked = true,\n' },
      {
        file: CODES,
        find: '  const t = useTranslations();\n  const locale = useLocale() as Locale;\n  const router = useRouter();',
        replace:
          '  const moneyOpen = !_asked;\n  const t = useTranslations();\n  const locale = useLocale() as Locale;\n  const router = useRouter();',
      },
    ],
  },
  {
    name: 'v843-the-codes-file-keeps-what-was-collected',
    breaks: [TEST],
    expect: '> the file has a column for what was collected with Finance only',
    edits: [
      { file: 'src/modules/codes/export.ts', find: 'moneyOpen ? [[head(', replace: 'moneyOpen || true ? [[head(' },
    ],
  },
];
