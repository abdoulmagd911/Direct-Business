// Landing 68 (the review of 2 Dec) — My day and Tasks behaviour, in the browser
// (tests/e2e/landing-68-my-day-and-tasks.spec.ts). The database's own sabotages are under supabase/tests/sabotage.
const TICK = 'src/modules/tasks/screens/StatusControl.tsx';
const BLOCK = 'src/modules/my-day/screens/TodayBlock.tsx';
const RECORD = 'src/modules/tasks/screens/TaskRecord.tsx';
const E2E = 'e2e:tests/e2e/landing-68-my-day-and-tasks.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l68-a-done-task-has-no-untick',
    breaks: [E2E],
    expect: 'a done task on My day has an untick',
    // the done branch is never taken (a done task is closed); 'never' is no meaning a task can have, so that edit
    // stopped the build and the spec never ran — red, but not for this reason (found at the merge rehearsal, 23 Dec)
    edits: [
      {
        file: TICK,
        find: "  if (task.meaning === 'done') {",
        replace: "  if (task.meaning === 'done' && !closed) {",
      },
    ],
  },
  {
    name: 'e2e-l68-the-choice-is-one-browsers',
    breaks: [E2E],
    // the spec first reads the person's profile, so that is the line that goes red when the choice is not sent
    expect: 'the choice is kept on the person’s profile',
    edits: [{ file: BLOCK, find: "      await rpc('my_day_view_set', { p_view: v });\n", replace: '' }],
  },
  {
    name: 'e2e-l68-edit-does-not-name-the-responsible',
    breaks: [E2E],
    expect: 'Edit names the Responsible',
    edits: [
      {
        file: RECORD,
        find: '              <span>{names.person(task.owner_id)}</span>\n              {onHandOver ? (',
        replace: '              {onHandOver ? (',
      },
    ],
  },
];
