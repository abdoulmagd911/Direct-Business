// Landing 92 (V591 to V594) — achievements, the KPIs and invoices. Each sabotage takes one promise back; the test named
// must go red. The database's own rules are proven in supabase/tests/sabotage (ACH-17, ACH-18).
const UNIT = 'unit:tests/unit/perf/landing-92-achievements-kpis-and-invoices.test.tsx';

export const sabotages = [
  {
    name: 'l92-an-achievement-out-of-the-kpis-does-not-say-so',
    breaks: [UNIT],
    expect: '> says that it is out of the KPIs, and says nothing when it counts',
    edits: [
      {
        file: 'src/modules/perf/screens/AchievementList.tsx',
        find: 'row.counts_for_kpi === false ?',
        replace: 'row.counts_for_kpi === null ?',
      },
    ],
  },
  {
    name: 'l92-the-linked-revenue-shows-on-both-cards',
    breaks: [UNIT],
    expect: '> a KPI shows the revenue of its linked invoices once, beside an actual that stays its own',
    edits: [
      {
        file: 'src/modules/perf/screens/KpiPace.tsx',
        find: ' && r === rows.find((x) => x.category_id === r.category_id)',
        replace: '',
      },
    ],
  },
  {
    name: 'l92-a-credit-note-is-offered',
    breaks: [UNIT],
    expect: '> offers sales only, each as what it is',
    edits: [{ file: 'src/modules/perf/invoices.ts', find: ' || NOT_A_SALE.includes(String(r.kind))', replace: '' }],
  },
  {
    name: 'l92-an-unread-list-reads-as-none',
    breaks: [UNIT],
    expect: '> that could not be read are never an empty list',
    edits: [
      {
        file: 'src/modules/perf/screens/AchievementInvoices.tsx',
        find: "<p className=\"text-sm text-muted\">{tc('state.failed', { what: t('title') })}</p>",
        replace: '<p className="text-sm text-muted">{t(\'none\')}</p>',
      },
    ],
  },
];
