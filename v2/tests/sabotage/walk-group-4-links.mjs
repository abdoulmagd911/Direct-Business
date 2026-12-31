// The walk of KPIs, achievements and appraisal (V861, V862, and the reason of a refused Undo). Each sabotage takes one
// promise back; the test named must go red. The database's rule is proven in supabase/tests/sabotage (ACH-21).
const UNIT = 'unit:tests/unit/perf/walk-group-4-links.test.tsx';

export const sabotages = [
  {
    name: 'walk-4-a-kpi-opens-every-plans-achievements',
    breaks: [UNIT],
    expect: '> open from its actual, for its category, month and plan',
    edits: [{ file: 'src/modules/perf/screens/KpiPace.tsx', find: 'month, plan: r.plan_id }', replace: 'month }' }],
  },
  {
    name: 'walk-4-a-typed-kpi-offers-achievements',
    breaks: [UNIT],
    expect: '> are not offered where there are none: a typed result, or nothing yet',
    edits: [
      {
        file: 'src/modules/perf/screens/KpiPace.tsx',
        find: "r.measure !== 'typed' && Number(r.actual) > 0",
        replace: 'Number(r.actual) >= 0',
      },
    ],
  },
  {
    name: 'walk-4-the-plan-in-the-address-is-not-asked-for',
    breaks: [UNIT],
    expect: '> are asked of the database by the plan in the address, and only by a real one',
    edits: [{ file: 'src/modules/perf/types.ts', find: '...(f.plan ? { kpi_plan: f.plan } : {}),', replace: '' }],
  },
  {
    name: 'walk-4-an-unpaid-invoice-opens-among-the-counted',
    breaks: [UNIT],
    expect: '> opens the invoice in the Ledger, on its own day',
    edits: [
      {
        file: 'src/modules/perf/screens/AchievementInvoices.tsx',
        find: 'invoiceHitRoute(i)',
        replace: 'invoiceHitRoute({ created_on: i.created_on })',
      },
    ],
  },
  {
    name: 'walk-4-a-refused-undo-says-the-server-did-not-answer',
    breaks: [UNIT],
    expect: '> says why from the toast of the change just made',
    edits: [
      {
        file: 'src/core/commands/command.ts',
        find: 'const e = body?.error;',
        replace:
          "const e = (body ?? undefined) as { kind?: DbError['kind']; key?: string; detail?: string } | undefined;",
      },
    ],
  },
  {
    name: 'walk-4-a-refused-undo-loses-its-reason',
    breaks: [UNIT],
    expect: '> keeps the detail its sentence names, from a record and from Recently deleted',
    edits: [
      { file: 'src/core/commands/undo.ts', find: 'json.error.key, json.error.detail', replace: 'json.error.key' },
    ],
  },
];
