// Landing 79 — the numbered reports in the browser (tests/e2e/landing-79-reports.spec.ts and its Arabic half).
const E2E = 'e2e:tests/e2e/landing-79-reports.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l79-an-issue-offers-an-undo',
    breaks: [E2E],
    expect: 'a manager starts a month’s report, types in it and issues it',
    edits: [
      {
        file: 'src/modules/reports/save.ts',
        find: "  await rpc('report_issue', { p_id: r.id, p_version: r.version });\n  return {};",
        replace: "  return written(rpc('report_issue', { p_id: r.id, p_version: r.version }));",
      },
    ],
  },
  {
    name: 'e2e-l79-a-closed-section-stays-closed-on-paper',
    breaks: [E2E],
    expect: 'a report leaves as slides and on paper',
    edits: [
      {
        file: 'src/modules/reports/screens/Sheet.tsx',
        find: "'hidden print:block')} data",
        replace: "'hidden')} data",
      },
    ],
  },
  {
    name: 'e2e-l79-a-figure-has-no-arabic-word',
    breaks: ['e2e:tests/e2e/landing-79-reports-arabic.alone.spec.ts'],
    expect: 'the reports read right to left',
    edits: [
      {
        file: 'src/modules/reports/screens/Sheet.tsx',
        find: "t(k === 'units' ? 'sources.bookings' : `sources.${k}`)}</dt>",
        replace: 'k}</dt>',
      },
    ],
  },
];
