// Escape closes an Edit window nobody has changed and keeps one somebody has; and three small faults beside it (V595, V596).
const ESCAPE = 'unit:tests/unit/ui/escape-closes-an-edit-window-nobody-has-changed.test.tsx';
const REPORTS = 'unit:tests/unit/reports/landing-79-the-numbered-reports.test.ts';
const HOOK = 'src/ui/use-changed.ts';

export const sabotages = [
  {
    name: 'a-colleagues-page-leads-to-no-access',
    breaks: ['e2e:tests/e2e/small-faults-before-go-live.alone.spec.ts'],
    expect: 'a member is led to a page they may not open',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: "back={{ href: admin ? '/settings/org?tab=people' : homeOf(me)",
        replace: "back={{ href: '/settings/org?tab=people'",
      },
    ],
  },
  {
    name: 'escape-keeps-a-window-nobody-changed',
    breaks: [ESCAPE],
    expect: 'Escape closes a window nobody changed',
    edits: [{ file: HOOK, find: 'openFor !== null && now !== at.first', replace: 'openFor !== null' }],
  },
  {
    name: 'escape-drops-typed-words',
    breaks: [ESCAPE],
    expect: 'Escape keeps typed words',
    edits: [{ file: HOOK, find: 'openFor !== null && now !== at.first', replace: 'false' }],
  },
  {
    name: 'two-parts-of-a-year-share-a-name',
    breaks: [REPORTS],
    expect: 'two yearly reports of one longer year are told apart',
    edits: [
      {
        file: 'src/modules/reports/export/outline.ts',
        find: "nth > 1 ? 'period.yearPart' : 'period.year'",
        replace: "'period.year'",
      },
    ],
  },
  {
    name: 'the-dialog-forgets-a-leavers-kpis',
    breaks: ['unit:tests/unit/reports/landing-85-provisional-leaves-with-a-report.test.ts'],
    expect: 'the KPIs they are Responsible for',
    edits: [{ file: 'src/modules/org/open-work.ts', find: ' + (w.kpis ?? 0)', replace: '' }],
  },
];
