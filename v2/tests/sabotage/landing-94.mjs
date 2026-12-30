// Landing 94 — a corrected report's words and files (tests/unit/reports/landing-94-…) and its screens
// (tests/e2e/landing-94-corrected-reports.spec.ts and its Arabic half). The database's breaks are the .sql files.
const UNIT = 'unit:tests/unit/reports/landing-94-a-correction-says-what-changed.test.ts';
const E2E = 'e2e:tests/e2e/landing-94-corrected-reports.spec.ts';
const OUTLINE = 'src/modules/reports/export/outline.ts';
const SHEET = 'src/modules/reports/screens/Sheet.tsx';

export const sabotages = [
  {
    name: 'l94-the-files-forget-the-version',
    breaks: [UNIT],
    expect: 'the CSV says the version',
    edits: [{ file: OUTLINE, find: "      [t('version'), String(r.edition)],\n", replace: '' }],
  },
  {
    name: 'l94-the-files-forget-what-changed',
    breaks: [UNIT],
    expect: 'the CSV says the version',
    edits: [{ file: OUTLINE, find: 'r.corrects.changes.length\n', replace: 'false as boolean\n' }],
  },
  {
    name: 'l94-a-replaced-report-leaves-without-saying-so',
    breaks: [UNIT],
    expect: 'a replaced report says so',
    edits: [{ file: OUTLINE, find: '...(r.replaced_by ?', replace: '...(false as boolean && r.replaced_by ?' }],
  },
  {
    name: 'l94-a-shorter-list-does-not-say-so',
    breaks: [UNIT],
    expect: 'the list may be shorter',
    edits: [{ file: OUTLINE, find: '(s) => s.closed ||', replace: '(s) => (false as boolean) ||' }],
  },
  {
    name: 'l94-the-difference-is-left-out',
    breaks: [UNIT],
    expect: 'with the difference',
    edits: [
      { file: OUTLINE, find: 'const d = Number(b) - Number(a);', replace: "const d = 0;\n    if (!d) return '';" },
    ],
  },
  {
    name: 'l94-the-files-hide-the-day-of-the-pipeline',
    breaks: [UNIT],
    expect: 'the pipeline says which day it is from',
    edits: [{ file: OUTLINE, find: 'return as_of ? {', replace: 'return (false as boolean) && as_of ? {' }],
  },
  {
    name: 'e2e-l94-the-page-hides-the-day-of-the-pipeline',
    breaks: [E2E],
    expect: 'an issued report is corrected',
    edits: [{ file: SHEET, find: '{s.data.as_of ? <Quiet>', replace: '{(false as boolean) && s.data.as_of ? <Quiet>' }],
  },
  {
    name: 'e2e-l94-a-replaced-report-looks-current',
    breaks: [E2E],
    expect: 'an issued report is corrected',
    edits: [{ file: SHEET, find: '{report.replaced_by ? (', replace: '{(false as boolean) && report.replaced_by ? (' }],
  },
  {
    name: 'e2e-l94-an-arabic-correction-has-no-word',
    breaks: ['e2e:tests/e2e/landing-94-corrected-reports-arabic.alone.spec.ts'],
    expect: 'a corrected report reads right to left',
    edits: [{ file: SHEET, find: "{t('reason')}: ", replace: 'Reason: ' }],
  },
];
