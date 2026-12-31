// V899: an invoice's change says what a person changed. Each break takes one part back; the test named must go red.
const WORDS = 'src/ui/record/diff-words.ts';
const TEST = 'unit:tests/unit/shell/an-invoice-change-reads-in-plain-words.test.tsx';

export const sabotages = [
  {
    name: 'activity-says-where-a-field-came-from',
    breaks: [TEST],
    expect: 'a cancelled invoice says its status once',
    edits: [{ file: WORDS, find: "  'src',\n", replace: '' }],
  },
  {
    name: 'activity-says-an-invoice-status-twice',
    breaks: [TEST],
    expect: 'a cancelled invoice says its status once',
    edits: [{ file: WORDS, find: "f.endsWith('_raw') && saidAlready", replace: 'false && saidAlready' }],
  },
  {
    name: 'activity-export-keeps-the-fields-the-app-keeps-for-itself',
    breaks: [TEST],
    expect: 'the exported file leaves the same fields out',
    edits: [
      {
        file: 'src/modules/settings/activity-export.ts',
        find: "shownFields(c.fields).filter((f) => f !== 'id')",
        replace: "c.fields.filter((f) => f !== 'id')",
      },
    ],
  },
  {
    name: 'activity-says-a-changed-product-twice',
    breaks: [TEST],
    expect: 'a changed product is said once',
    edits: [
      { file: WORDS, find: "f.endsWith('_raw') && saidAlready", replace: "f.endsWith('status_raw') && saidAlready" },
    ],
  },
];
