// Landing 65 (V671) — who may write, in the browser (tests/e2e/landing-65-who-may-write.spec.ts).
const E2E = 'e2e:tests/e2e/landing-65-who-may-write.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l65-a-viewer-gets-the-new-task-form',
    breaks: [E2E],
    expect: 'a Viewer at /tasks/new is told adding is not theirs',
    edits: [
      {
        file: 'src/modules/tasks/screens/QuickAdd.tsx',
        find: 'if (!mayAddTask(me.levels.tasks))',
        replace: 'if (false as boolean)',
      },
    ],
  },
];
