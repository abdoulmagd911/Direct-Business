// Landing 71 (the November review, R31) · "Week starts on" reaches the screens: the month grid, the Tasks calendar,
// the date box's calendar, the weekly review's door, the Next week choice and the read of the setting itself. Each
// sabotage takes one of those back; the test named must go red for it. The database's part: WEEK-01 and its own
// sabotages under supabase/tests/sabotage.
const RULES = 'src/modules/tasks/rules.ts';
const CALENDAR = 'src/modules/tasks/screens/TaskCalendar.tsx';
const DATE_BOX = 'src/ui/DatePicker.tsx';
const DOOR = 'src/modules/weekly-review/screens/WeekDoor.tsx';
const REVIEW = 'src/modules/weekly-review/logic.ts';
const WHEN = 'src/modules/my-day/when.ts';
const ALERT = 'src/modules/my-day/reminder-alert.ts';
const WEEK = 'src/core/settings/week.ts';
const APP = 'src/core/settings/app.ts';
const TEST = 'unit:tests/unit/tasks/landing-71-the-week-starts-on-the-workspaces-day.test.tsx';
const READ = 'unit:tests/unit/settings/landing-71-the-app-settings-carry-the-week-start.test.ts';

export const sabotages = [
  {
    name: 'l71-the-grid-always-starts-on-sunday',
    breaks: [TEST],
    expect: '> the month grid starts its weeks on that day, and still holds every day of the month once',
    edits: [
      {
        file: RULES,
        find: 'start.setUTCDate(1 - ((first.getUTCDay() - weekStart + 7) % 7));',
        replace: 'start.setUTCDate(1 - first.getUTCDay());',
      },
    ],
  },
  {
    // the day before the month's first is taken for the week's start: a month that begins on it gains an empty week
    name: 'l71-the-grid-steps-back-a-whole-week',
    breaks: [TEST],
    expect: 'no empty first week',
    edits: [
      {
        file: RULES,
        find: 'start.setUTCDate(1 - ((first.getUTCDay() - weekStart + 7) % 7));',
        replace: 'start.setUTCDate(1 - (((first.getUTCDay() - weekStart + 6) % 7) + 1));',
      },
    ],
  },
  {
    name: 'l71-the-tasks-calendar-ignores-the-setting',
    breaks: [TEST],
    expect: '> the Tasks calendar draws the week from the setting the page was handed',
    edits: [
      {
        file: CALENDAR,
        find: 'const weeks = monthWeeks(month, useWeekStart());',
        replace: 'const weeks = monthWeeks(month);',
      },
    ],
  },
  {
    name: 'l71-the-date-box-ignores-the-setting',
    breaks: [TEST],
    expect: "> the date box's calendar starts its weeks on the same day",
    edits: [
      {
        file: DATE_BOX,
        find: 'const weeks = monthWeeks(shownMonth, weekStart);',
        replace: 'const weeks = monthWeeks(shownMonth);',
      },
    ],
  },
  {
    name: 'l71-the-door-is-kept-under-sunday',
    breaks: [TEST],
    expect: 'kept under the Monday',
    edits: [
      {
        file: DOOR,
        find: 'const key = weekDoorKey(weekStartOf(day, useWeekStart()));',
        replace: 'const key = weekDoorKey(weekStartOf(day));',
      },
    ],
  },
  {
    name: 'l71-the-door-key-counts-from-sunday',
    breaks: [TEST],
    expect: 'a Sunday is the last day of a Monday week',
    edits: [
      {
        file: REVIEW,
        find: 'start.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekStart + 7) % 7));',
        replace: 'start.setUTCDate(d.getUTCDate() - d.getUTCDay());',
      },
    ],
  },
  {
    name: 'l71-next-week-is-always-a-sunday',
    breaks: [TEST],
    expect: '2026-10-11: Monday week',
    edits: [{ file: WHEN, find: 'while (d.getUTCDay() !== weekStart);', replace: 'while (d.getUTCDay() !== 0);' }],
  },
  {
    // a week that starts on a Saturday would put Next week on the weekend; the database moves it to the Sunday
    name: 'l71-next-week-may-fall-on-the-weekend',
    breaks: [TEST],
    expect: '2026-10-11: Saturday week',
    edits: [
      {
        file: WHEN,
        find: '  while (d.getUTCDay() !== weekStart);\n  while (isWeekend(d, weekend)) d.setUTCDate(d.getUTCDate() + 1);',
        replace: '  while (d.getUTCDay() !== weekStart);',
      },
    ],
  },
  {
    name: 'l71-the-chip-forgets-the-week-start',
    breaks: [TEST],
    expect: '> Next week is the day the database works out (my.next_week_day), on every day of the week',
    edits: [
      {
        file: WHEN,
        find: 'return nextWeek(now, weekStart, weekend, times);',
        replace: 'return nextWeek(now, undefined, weekend, times);',
      },
    ],
  },
  {
    name: 'l71-snooze-forgets-the-week-start',
    breaks: [TEST],
    expect: '> Next week is the day the database works out (my.next_week_day), on every day of the week',
    edits: [
      {
        file: ALERT,
        find: 'whenFor(key satisfies WhenKey, now, undefined, weekStart, weekend, times);',
        replace: 'whenFor(key satisfies WhenKey, now, undefined, undefined, weekend, times);',
      },
    ],
  },
  {
    name: 'l71-an-unknown-day-reads-as-monday',
    breaks: [TEST],
    expect: '> the setting is read as stored; anything the screens do not know reads as Sunday',
    edits: [
      {
        file: WEEK,
        find: 'WEEK_STARTS.find((d) => d === stored) ?? DEFAULT_WEEK_START;',
        replace: "WEEK_STARTS.find((d) => d === stored) ?? 'monday';",
      },
    ],
  },
  {
    name: 'l71-a-saturday-week-is-drawn-from-sunday',
    breaks: [TEST],
    expect: '> the month grid starts its weeks on that day, and still holds every day of the month once',
    edits: [
      {
        file: WEEK,
        find: '{ saturday: 6, sunday: 0, monday: 1 }',
        replace: '{ saturday: 0, sunday: 0, monday: 1 }',
      },
    ],
  },
  {
    // the page is never told: the settings read drops the week start, and every screen falls back to Sunday
    name: 'l71-the-settings-read-drops-the-week-start',
    breaks: [READ],
    expect: '> the week start the admin set is what the pages are handed',
    edits: [
      {
        file: APP,
        find: "week_starts_on: readWeekStart(v['work.week_starts_on']),",
        replace: 'week_starts_on: DEFAULT_WEEK_START,',
      },
    ],
  },
];
