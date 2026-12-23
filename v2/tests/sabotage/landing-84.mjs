// Landing 84 (V740 to V749) · nineteen more fixed values are settings, on the way from the one read every page makes to
// the words on the screen. Each sabotage puts a fixed value back in one place, or takes one rule of the lists away; the
// test named must go red for it. The database's part: MORE-01 to MORE-08 and their sabotages.
const TEST = 'unit:tests/unit/settings/landing-84-the-values-the-screens-count-with.test.tsx';
const REPORTS = 'unit:tests/unit/reports/landing-79-the-numbered-reports.test.ts';
const RULES = 'src/core/settings/rules.ts';
const LOGIC = 'src/modules/my-day/logic.ts';
const WHEN = 'src/modules/my-day/when.ts';
const DAY = 'src/modules/my-day/screens/';
const LIST = 'src/modules/settings/screens/ListEditor.tsx';
const EDITOR = 'src/modules/settings/screens/SchemaEditor.tsx';

const one = (name, expect, file, find, replace, test = TEST) => ({
  name: `l84-${name}`,
  breaks: [test],
  expect,
  edits: [{ file, find, replace }],
});
const READ = '> carries every value, and what is missing or not what it should be starts as it was';
const TIMES = '> Later today, the morning and the snooze take the times set';
const LISTS = '> a kind in use is hidden without moving a record; another list still asks where its records go';
const OUTCOME = '> an outcome is asked its type; its meaning is chosen when it is added, and never after';
const YEAR = '> an appraisal year starts and ends where the database says it does (Landing 84)';

export const sabotages = [
  one('a-group-of-none-reaches-the-screens', READ, RULES, 'v >= low ? v : start', 'v >= 0 ? v : start'),
  one(
    'a-time-that-is-no-time-is-read',
    READ,
    RULES,
    "typeof v === 'string' && TIME.test(v) ? v : start",
    "typeof v === 'string' ? v : start",
  ),
  one('the-times-are-in-the-order-they-were-added', READ, RULES, '[...chips].sort()', '[...chips]'),
  one(
    'the-read-drops-the-first-year',
    READ,
    RULES,
    "whole(answer['overview.first_year'], s.first_year, 1)",
    's.first_year',
  ),
  one(
    'urgent-is-two-days-again',
    '> a task is urgent from the days set',
    LOGIC,
    'daysUntil(t.due_on, day) <= urgentDays',
    'daysUntil(t.due_on, day) <= 2',
  ),
  one(
    'three-of-each-again',
    '> a group of Today’s Three holds as many as set',
    LOGIC,
    'out[g].length >= each) continue',
    'out[g].length >= 3) continue',
  ),
  one(
    'the-kinds-stand-by-name',
    '> the kinds of task stand in the order of the list in Settings',
    LOGIC,
    'return at < 0 ? order.length : at;',
    'return at < 0 ? order.length : 0;',
  ),
  one(
    'the-nudge-forgets-the-partner-switch',
    '> a done task is asked to be logged by the partner and the priorities set',
    'src/modules/tasks/rules.ts',
    '(nudge.partner && task.partner_id !== null)',
    '(task.partner_id !== null)',
  ),
  one(
    'the-nudge-asks-for-high-alone',
    '> a done task is asked to be logged by the partner and the priorities set',
    'src/modules/tasks/rules.ts',
    'nudge.priorities.includes(task.priority)',
    "task.priority === 'high'",
  ),
  one('later-today-is-three-hours-again', TIMES, WHEN, 'times.later_hours * 60', '3 * 60'),
  one(
    'the-morning-is-nine-again',
    TIMES,
    WHEN,
    'day: nextWorkingDay(riyadhNow(now).day, weekend),\n  time: times.morning,',
    "day: nextWorkingDay(riyadhNow(now).day, weekend),\n  time: '09:00',",
  ),
  one(
    'a-notice-comes-back-at-eight-again',
    TIMES,
    WHEN,
    'weekend)}T${rule.back_at}:00+03:00`);\n\n/**\n * The Riyadh day',
    'weekend)}T08:00:00+03:00`);\n\n/**\n * The Riyadh day',
  ),
  one('a-week-is-seven-days-again', TIMES, WHEN, 'd.getUTCDate() + rule.week_days', 'd.getUTCDate() + 7'),
  one(
    'past-work-starts-in-2024-again',
    '> past work is offered from the first year set',
    'src/ui/grid/source.ts',
    'for (let y = firstYear; y <= toYear!; y++)',
    'for (let y = 2024; y <= toYear!; y++)',
  ),
  one(
    'the-second-band-starts-at-31-again',
    '> the bands and the age of the Payments figures follow the days set',
    'src/modules/finance/checks.ts',
    '{ from: s.first + 1, to: s.second }',
    '{ from: 31, to: s.second }',
  ),
  one(
    'the-stamp-is-old-after-two-days-again',
    '> the bands and the age of the Payments figures follow the days set',
    'src/modules/finance/figures.ts',
    'age > staleDays',
    'age > 2',
  ),
  one(
    'the-chips-are-the-old-times',
    '> the chips under Pick a day',
    `${DAY}WhenPicker.tsx`,
    '{times.chips.map((c) => (',
    "{['08:00', '09:00', '12:00', '15:00', '17:00'].map((c) => (",
  ),
  one(
    'the-bell-forgets-the-hour',
    '> the bell’s Snooze says the hour and the days set',
    'src/ui/shell/NotificationsPanel.tsx',
    "t('notifications.snoozeDay', { day: tomorrowName, time: rule.back_at })",
    "t('notifications.snoozeDay', { day: tomorrowName, time: '08:00' })",
  ),
  one(
    'a-note-is-logged-as-any-type',
    '> a note is logged as any type that counts as a call or a meeting, and as no other',
    `${DAY}TurnDialogs.tsx`,
    'types.filter((x) => countsAs(x))',
    'types.filter((x) => x.id)',
  ),
  one('hiding-a-kind-moves-its-records', LISTS, LIST, '(usage ?? 0) > 0 && !kept', '(usage ?? 0) > 0'),
  one('a-list-in-use-is-hidden-with-no-replacement', LISTS, LIST, '(usage ?? 0) > 0 && !kept', 'false'),
  one(
    'a-new-entry-has-no-place',
    '> a new entry goes last, with its two names',
    LIST,
    'String(Math.max(0, ...rows.map((x) => x.sort ?? 0)) + 10)',
    "''",
  ),
  one(
    'what-a-type-counts-as-is-never-asked',
    '> an activity type says what it counts as, and may be told so later',
    LIST,
    "options: ['call', 'meeting'], optional: true, later: true }",
    "options: ['call', 'meeting'], optional: true }",
  ),
  one(
    'an-outcome-is-saved-with-no-type',
    OUTCOME,
    LIST,
    "(editing !== 'new' || extras.every((x) => x.optional || !!draft.extras[x.col]))",
    'true',
  ),
  one(
    'a-meaning-is-offered-again-later',
    OUTCOME,
    LIST,
    "disabled={editing !== 'new' && !x.later}",
    'disabled={false}',
  ),
  one(
    'the-last-time-is-removed',
    '> a list of times is time boxes, added and removed inside its limits',
    EDITOR,
    'disabled={list.length <= (schema.minItems ?? 0)}',
    'disabled={false}',
  ),
  one(
    'times-are-added-without-end',
    '> a list of times is time boxes, added and removed inside its limits',
    EDITOR,
    "disabled={full}\n            onClick={() => onChange([...list, ''])}",
    "disabled={false}\n            onClick={() => onChange([...list, ''])}",
  ),
  one(
    'a-department-is-offered-its-own-bands',
    '> each is one value for everyone',
    'src/modules/settings/screens/SettingCard.tsx',
    "  'finance.ageing_days',\n",
    '',
  ),
  one(
    'the-third-band-is-named-before-the-second',
    '> the bands are named in their order, whatever order the database keeps them in',
    'src/modules/settings/words.ts',
    "const BAND_ORDER = ['first', 'second', 'third', 'label', 'from_pct', 'to_pct'];",
    'const BAND_ORDER: string[] = [];',
  ),
  one(
    'the-log-says-the-parts-raw',
    '> the Settings log names each part of a value, in both languages',
    'src/ui/record/diff-words.ts',
    'if (boxes.every(([word]) => word)) return',
    'if (boxes.every(([word]) => !word)) return',
  ),
  one(
    'a-page-drawn-on-the-server-asks-for-the-values',
    '> only a screen drawn in the browser asks for the values: a page drawn on the server is handed them',
    'src/modules/my-day/screens/TodaysThree.tsx',
    "'use client';",
    '',
  ),
  one(
    'the-year-ignores-the-start-told',
    YEAR,
    'src/modules/reports/types.ts',
    '(own && starts[year]) || `${year}',
    '`${year}',
    REPORTS,
  ),
  one(
    'the-year-is-always-twelve-months',
    YEAR,
    'src/modules/reports/types.ts',
    '(own && starts[year + 1]) || addMonths(first, 12)',
    'addMonths(first, 12)',
    REPORTS,
  ),
];
