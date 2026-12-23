// Landing 79 — the numbered reports' periods, numbers and exports (V715, V716, V719), without a browser.
const UNIT = 'unit:tests/unit/reports/landing-79-the-numbered-reports.test.ts';
const TYPES = 'src/modules/reports/types.ts';
const OUTLINE = 'src/modules/reports/export/outline.ts';

export const sabotages = [
  {
    name: 'l79-an-appraisal-kind-starts-in-january',
    breaks: [UNIT],
    expect: 'one that follows the appraisal year in April',
    edits: [{ file: TYPES, find: "kind.follows === 'appraisal' ? '04' : '01'", replace: "'01'" }],
  },
  {
    name: 'l79-a-period-still-running-is-offered-first',
    breaks: [UNIT],
    expect: 'offers the last period that is over, else the first one free',
    edits: [{ file: TYPES, find: 'addMonths(p, months) <= today', replace: 'p <= today' }],
  },
  {
    name: 'l79-a-closed-section-leaves-with-its-figures',
    breaks: [UNIT],
    expect: 'a section closed to the reader leaves as closed, never with its figures',
    edits: [{ file: OUTLINE, find: "lines: [t('closed')]", replace: 'lines: []' }],
  },
  {
    name: 'l79-the-slides-carry-raw-text',
    breaks: [UNIT],
    expect: 'the slides: a cover, then every section, each part of the file declared once',
    edits: [{ file: 'src/modules/reports/export/pptx.ts', find: ".replaceAll('<', '&lt;')", replace: '' }],
  },
];
