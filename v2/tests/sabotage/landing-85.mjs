// Landing 85 — the Provisional mark in a report's files (V362) and every kind of open work (V363), without a browser.
const UNIT = 'unit:tests/unit/reports/landing-85-provisional-leaves-with-a-report.test.ts';
const OUTLINE = 'src/modules/reports/export/outline.ts';

export const sabotages = [
  {
    name: 'l85-the-results-leave-unmarked',
    breaks: [UNIT],
    expect: 'the Results leave marked Provisional',
    edits: [{ file: OUTLINE, find: '...mark(s.data.now),', replace: '' }],
  },
  {
    name: 'l85-the-finance-summary-leaves-unmarked',
    breaks: [UNIT],
    expect: 'the Finance summary leaves marked Provisional too',
    edits: [{ file: OUTLINE, find: '...mark(s.data),', replace: '' }],
  },
  {
    name: 'l85-known-costs-leave-marked',
    breaks: [UNIT],
    expect: 'a report whose costs are all known carries no mark',
    edits: [{ file: OUTLINE, find: 'Number(m.provisional.units) > 0', replace: 'Number(m.provisional.units) >= 0' }],
  },
  {
    name: 'l85-cards-are-not-open-work-on-the-screen',
    breaks: [UNIT],
    expect: 'counts recurring templates, Pipeline cards and draft reports with the rest',
    edits: [{ file: 'src/modules/org/open-work.ts', find: ' + (w.cards ?? 0)', replace: '' }],
  },
  {
    name: 'l86-draft-reports-are-not-open-work-on-the-screen',
    breaks: [UNIT],
    expect: 'counts recurring templates, Pipeline cards and draft reports with the rest',
    edits: [{ file: 'src/modules/org/open-work.ts', find: ' + (w.reports ?? 0)', replace: '' }],
  },
];
