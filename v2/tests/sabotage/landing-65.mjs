// Landing 65 (V671) — who may write: what a reader is shown. Each sabotage takes one promise back; the test named
// must go red for it. The database's side is in supabase/tests/sabotage (WMW-01).
const UNIT = 'unit:tests/unit/tasks/landing-65-a-reader-is-told-adding-a-task-is-not-theirs.test.tsx';

export const sabotages = [
  {
    name: 'l65-a-reader-gets-the-new-task-form',
    breaks: [UNIT],
    expect: '> a Viewer gets one plain line and no form',
    edits: [
      {
        file: 'src/modules/tasks/screens/QuickAdd.tsx',
        find: 'if (!mayAddTask(me.levels.tasks))',
        replace: 'if (false as boolean)',
      },
    ],
  },
  {
    name: 'l65-own-is-not-enough-to-add-a-task',
    breaks: [UNIT],
    expect: '> adding a task takes Own or Full on Tasks, the level the database asks for',
    edits: [
      {
        file: 'src/modules/tasks/rules.ts',
        find: "level === 'own' || level === 'full';",
        replace: "level === 'full';",
      },
    ],
  },
];
