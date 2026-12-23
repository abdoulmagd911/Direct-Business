// Landing 77 — Projects in the browser (tests/e2e/landing-77-projects-that-open.spec.ts and its alone spec).
const E2E = 'e2e:tests/e2e/landing-77-projects-that-open.spec.ts';
const ALONE = 'e2e:tests/e2e/landing-77-edit-projects.alone.spec.ts';
const DIR = 'src/modules/projects/screens';

export const sabotages = [
  {
    name: 'e2e-l77-a-tick-does-nothing',
    breaks: [E2E],
    expect: 'a project on a PC',
    edits: [
      {
        file: `${DIR}/ProjectScreen.tsx`,
        find: 'onClick={() => void press?.()}',
        replace: 'onClick={() => undefined}',
      },
    ],
  },
  {
    name: 'e2e-l77-a-task-is-added-without-its-kind-of-work',
    breaks: [E2E],
    expect: 'a project on a PC',
    edits: [{ file: `${DIR}/ProjectScreen.tsx`, find: 'work_type: p.work_type,', replace: "work_type: 'internal'," }],
  },
  {
    name: 'e2e-l77-a-phone-shows-the-whole-table',
    breaks: [E2E],
    expect: 'on a phone: the list and a project',
    edits: [{ file: `${DIR}/ProjectsScreen.tsx`, find: 'shadow-1 max-md:hidden">', replace: 'shadow-1">' }],
  },
  {
    name: 'e2e-l77-a-hidden-column-stays-in-the-list',
    breaks: [ALONE],
    expect: 'Edit projects: a column, a status and a section by clicks',
    edits: [
      {
        file: `${DIR}/ProjectsScreen.tsx`,
        find: 'const columns = layout.columns.filter((c) => c.shown);',
        replace: 'const columns = layout.columns;',
      },
    ],
  },
];
