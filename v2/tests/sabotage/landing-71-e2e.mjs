// Landing 71 (the November review, R31) in the browser. Each sabotage takes the week start back from one place on
// the way to the screen; the browser test named must go red for it, with the words given.
// The spec: tests/e2e/landing-71-week-starts-on.alone.spec.ts.
const SPEC = 'e2e:tests/e2e/landing-71-week-starts-on.alone.spec.ts';
const LAYOUT = 'src/app/(app)/layout.tsx';
const CALENDAR = 'src/modules/tasks/screens/TaskCalendar.tsx';
const DATE_BOX = 'src/ui/DatePicker.tsx';

export const sabotages = [
  {
    // the layout reads the setting and hands it to nobody
    name: 'e2e-l71-the-layout-keeps-the-week-start',
    breaks: [SPEC],
    expect: 'Monday first once the workspace set it',
    edits: [
      {
        file: LAYOUT,
        find: '<AppFlagsProvider arabicEnabled={app.arabic_enabled} weekStartsOn={app.week_starts_on}>',
        replace: '<AppFlagsProvider arabicEnabled={app.arabic_enabled}>',
      },
    ],
  },
  {
    name: 'e2e-l71-the-tasks-calendar-starts-on-sunday',
    breaks: [SPEC],
    expect: 'Monday first once the workspace set it',
    edits: [
      {
        file: CALENDAR,
        find: 'const weeks = monthWeeks(month, useWeekStart());',
        replace: 'const weeks = monthWeeks(month);',
      },
    ],
  },
  {
    name: 'e2e-l71-the-date-box-starts-on-sunday',
    breaks: [SPEC],
    expect: "the date box's week starts on Monday",
    edits: [
      {
        file: DATE_BOX,
        find: 'const weeks = monthWeeks(shownMonth, weekStart);',
        replace: 'const weeks = monthWeeks(shownMonth);',
      },
    ],
  },
];
