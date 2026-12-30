// V588 — on Activity, "Show earlier" shows what it loads, and the button under the list never promises more than it opens.
const UNIT = 'unit:tests/unit/shell/the-activity-log-names-its-total-and-loads-earlier-pages.test.tsx';
const file = 'src/ui/record/ActivityTimeline.tsx';

export const sabotages = [
  {
    name: 'older-changes-load-behind-the-fold',
    breaks: [UNIT],
    expect: 'the older changes are on the screen',
    edits: [{ file, find: '      setOpen(true);\n', replace: '' }],
  },
  {
    name: 'show-all-promises-the-whole-log',
    breaks: [UNIT],
    expect: 'the button says what it opens',
    edits: [{ file, find: 'hasEarlier\n              ?', replace: 'false\n              ?' }],
  },
];
