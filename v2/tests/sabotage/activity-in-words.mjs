// Sabotages for B (26 Oct): a record's Activity tab reads in words, with Undo on the reader's newest action only.
const E2E = 'e2e:tests/e2e/a-tasks-activity-reads-in-words.spec.ts';
const TIMELINE = 'src/ui/record/ActivityTimeline.tsx';
// Landing 15 (F-B2-02, F-B5-13): the value-words live in the shared renderer now, not the timeline.
const DIFF_WORDS = 'src/ui/record/diff-words.ts';

export const sabotages = [
  {
    // one person in a field (a task's owner): since Landing 82 the database's answer names them, and an id would show
    name: 'activity-shows-a-persons-id',
    breaks: [E2E],
    expect: 'no id is ever shown',
    edits: [
      {
        file: TIMELINE,
        find: "return (locale === 'ar' ? (word.ar ?? word.en) : (word.en ?? word.ar)) ?? null;",
        replace: 'return String(value);',
      },
    ],
  },
  {
    // a list of people (who a note is shared with): the answer names none of them, the shared renderer does
    name: 'activity-shows-the-ids-in-a-list-of-people',
    breaks: [E2E],
    expect: 'no id in a list of people is ever shown',
    edits: [
      {
        file: DIFF_WORDS,
        find: "return people[v]?.displayName ?? '—';",
        replace: 'return v;',
      },
    ],
  },
  {
    // a day is shown as the database keeps it
    name: 'activity-shows-a-raw-date',
    breaks: [E2E],
    expect: 'no raw date is ever shown',
    edits: [
      {
        file: DIFF_WORDS,
        find: "      // A stored day or moment is written the one way the app writes a date, then a person's id by name.\n      const when = formatStoredDate(v, locale);",
        replace:
          "      // A stored day or moment is written the one way the app writes a date, then a person's id by name.\n      const when: string | null = null;",
      },
    ],
  },
  {
    // every request not undone offers Undo, as before
    name: 'activity-offers-undo-on-every-line',
    breaks: [E2E],
    expect: "Undo only on the reader's newest action",
    edits: [
      {
        file: TIMELINE,
        find: '(undoEvery || r.request_id === newestMine)',
        replace: '(undoEvery || true)',
      },
    ],
  },
];
