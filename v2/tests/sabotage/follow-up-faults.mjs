// The faults the follow-up test run found, each put back (V795).
const E2E = ['e2e:tests/e2e/follow-up-faults.alone.spec.ts'];

export const sabotages = [
  {
    name: 'a-copied-link-has-no-site',
    breaks: E2E,
    expect: 'the copied link has the site address',
    edits: [
      {
        file: 'src/ui/record/FileLinkButton.tsx',
        find: 'writeText(new URL(url, window.location.origin).href)',
        replace: 'writeText(url)',
      },
    ],
  },
  {
    name: 'the-calendar-has-no-name',
    breaks: E2E,
    expect: 'the calendar has a name',
    edits: [{ file: 'src/ui/DatePicker.tsx', find: "aria-label={t('datePicker.calendar')}", replace: '' }],
  },
  {
    name: 'my-day-leads-to-closed-tasks',
    breaks: E2E,
    expect: 'My day leads to a closed page',
    edits: [
      {
        file: 'src/modules/my-day/screens/TaskTitle.tsx',
        find: "!me || (me.levels.tasks ?? 'none') !== 'none'",
        replace: '!me || true',
      },
    ],
  },
  {
    name: 'wrap-up-offers-closed-tasks',
    breaks: E2E,
    expect: 'Wrap up offers a task it cannot save',
    edits: [
      {
        file: 'src/modules/my-day/screens/WrapUpDialog.tsx',
        find: 'tasksOpen ? (a.tasks ?? []) : []',
        replace: '(a.tasks ?? [])',
      },
    ],
  },
  {
    name: 'a-notes-chip-leads-to-closed-tasks',
    breaks: E2E,
    expect: 'My day leads to a closed page',
    edits: [
      {
        file: 'src/modules/my-day/screens/NoteBits.tsx',
        find: "to?.startsWith('/tasks/') && !tasksOpen ? null : to",
        replace: 'to',
      },
    ],
  },
];
