// Landing 61 (15 Dec) — the task shows the idea it became, in the browser (tests/e2e/landing-61-idea-on-task.spec.ts).
const RECORD = 'src/modules/tasks/screens/TaskRecord.tsx';
const E2E = 'e2e:tests/e2e/landing-61-idea-on-task.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l61-the-task-shows-no-idea',
    breaks: [E2E],
    expect: 'the task shows the idea it came from',
    edits: [{ file: RECORD, find: '{fromNote ? <FromNoteChip note={fromNote} /> : null}', replace: '' }],
  },
];
