// Sabotages for Activity in plain words, a refused Mark as left and the weekly review's line (V871 to V874).
const T = 'unit:tests/unit/shell/activity-reads-in-plain-words.test.tsx';
const HISTORY = 'src/ui/record/history.ts';
const WORDS = 'src/ui/record/diff-words.ts';

export const sabotages = [
  {
    // a handed-over record's own History says "Somebody marked as left", with no name, in place of what changed on it
    name: 'activity-a-records-own-history-says-somebody-left',
    breaks: [T],
    expect: 'Task changed',
    edits: [{ file: HISTORY, find: "r.changes.some((c) => c.entity === 'person');", replace: 'r.changes.length > 0;' }],
  },
  {
    // a new kind of record is registered and nobody writes its word
    name: 'activity-a-kind-of-record-without-a-word',
    breaks: [T],
    expect: 'add the word to messages/en.json and messages/ar.json',
    edits: [{ file: 'messages/ar.json', find: '"appraisal_score": "', replace: '"appraisal_score_word": "' }],
  },
  {
    name: 'activity-shows-the-code-name-of-a-kind',
    breaks: [T],
    expect: '> never shows the code name of a kind that has no word yet',
    edits: [{ file: WORDS, find: '?? plainWords(kind);', replace: '?? kind;' }],
  },
  {
    name: 'activity-shows-a-step-as-a-code-word',
    breaks: [T],
    expect: '> writes a step of an appraisal in words',
    edits: [{ file: WORDS, find: 'if (choice) return choice;', replace: 'if (choice) return v;' }],
  },
  {
    name: 'activity-a-leaver-reads-as-a-task',
    breaks: [T],
    expect: '> says that somebody was marked as left and opens that person',
    edits: [{ file: HISTORY, find: "r.changes.find((c) => c.entity === 'person')", replace: 'r.changes[0]' }],
  },
  {
    name: 'a-refused-reason-window-closes',
    breaks: [T],
    expect: 'refused: the window stays',
    edits: [
      {
        file: 'src/ui/ReasonDialog.tsx',
        find: 'if ((await onSave(reason.trim())) === false) return;',
        replace: 'await onSave(reason.trim());',
      },
    ],
  },
  {
    name: 'the-weekly-review-says-all-is-logged-over-a-task-that-is-not',
    breaks: [T],
    expect: '> says that everything is logged only when it is',
    edits: [
      {
        file: 'src/modules/weekly-review/screens/WeeklyReview.tsx',
        find: "list.rows.some((r) => r.kind === 'task' && !r.logged)",
        replace: 'false',
      },
    ],
  },
];
