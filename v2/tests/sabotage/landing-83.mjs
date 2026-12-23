// Landing 83 (V735 to V737) · the weekend, the weekly review day and the sign-in lock are settings, on the way from the
// one read every page makes to the words on the screen. Each sabotage puts a fixed number back in one place; the test
// named must go red for it. The database's part: DAYS-01, RVDAY-01, LOCK-04 and their sabotages.
const TEST = 'unit:tests/unit/settings/landing-83-fixed-numbers-are-settings.test.tsx';
const APP = 'src/core/settings/app.ts';
const WHEN = 'src/modules/my-day/when.ts';
const DAY = 'src/modules/my-day/screens/';
const ORG = 'src/modules/org/screens/';
const CARD = 'src/modules/settings/screens/SettingCard.tsx';
const EDITOR = 'src/modules/settings/screens/SchemaEditor.tsx';
const REVIEW = 'src/modules/weekly-review/screens/';

const one = (name, expect, file, find, replace) => ({
  name: `l83-${name}`,
  breaks: [TEST],
  expect,
  edits: [{ file, find, replace }],
});
const READ = '> carries the weekend, the review day and the minutes of the lock, and starts where it was';
const RULES = '> step over the weekend they are given, as the database does (DAYS-01)';
const DOOR = '> on the sign-in page, in both languages';

export const sabotages = [
  one(
    'the-read-drops-the-weekend',
    READ,
    APP,
    "weekend_days: readWeekend(v['work.weekend_days']),",
    'weekend_days: DEFAULT_WEEKEND,',
  ),
  one(
    'the-read-drops-the-review-day',
    READ,
    APP,
    "review_day: readReviewDay(v['work.review_day']),",
    'review_day: DEFAULT_REVIEW_DAY,',
  ),
  one(
    'the-read-drops-the-minutes',
    READ,
    APP,
    "lock_minutes: typeof lock === 'number' && lock > 0 ? lock : DEFAULT_LOCK_MINUTES,",
    'lock_minutes: DEFAULT_LOCK_MINUTES,',
  ),
  one(
    'a-weekend-of-no-days-reaches-the-screens',
    READ,
    'src/core/settings/week.ts',
    'return days.length && days.length < WEEK_DAYS.length ? days : DEFAULT_WEEKEND;',
    'return days;',
  ),
  one(
    'the-next-working-day-is-counted-from-friday-and-saturday',
    RULES,
    'src/modules/my-day/logic.ts',
    'while (isWeekend(d, weekend));',
    'while (isWeekend(d, DEFAULT_WEEKEND_NUMBERS));',
  ),
  one(
    'next-week-lands-on-a-day-off',
    'the Sunday is off: its Monday',
    WHEN,
    'while (isWeekend(d, weekend)) d.setUTCDate(d.getUTCDate() + 1);\n  return d.toISOString().slice(0, 10);\n}\n\n/** Whether',
    'return d.toISOString().slice(0, 10);\n}\n\n/** Whether',
  ),
  one(
    'the-chips-forget-the-weekend',
    '> the When chips',
    `${DAY}WhenPicker.tsx`,
    'whenFor(value, now, pick, useWeekStart(), weekend, times)',
    'whenFor(value, now, pick, useWeekStart())',
  ),
  one(
    'the-chips-name-the-old-day',
    '> the When chips',
    `${DAY}WhenPicker.tsx`,
    'tomorrowDayName(now, locale, weekend)',
    'tomorrowDayName(now, locale)',
  ),
  one(
    'quick-capture-picks-the-old-day',
    '> quick capture',
    `${DAY}QuickCapture.tsx`,
    'setPick(tomorrow(at, weekend, times));',
    'setPick(tomorrow(at));',
  ),
  one(
    'the-reminder-dialog-forgets-the-weekend',
    '> the reminder dialog',
    `${DAY}TurnDialogs.tsx`,
    'tomorrow(new Date(), weekend, times)',
    'tomorrow(new Date())',
  ),
  one(
    'the-reminder-alert-forgets-the-weekend',
    'the reminder alert',
    `${DAY}ReminderAlert.tsx`,
    'snoozeChoices(new Date(), weekStart, weekend, times)',
    'snoozeChoices(new Date(), weekStart)',
  ),
  one(
    'the-date-box-forgets-the-weekend',
    '> the date box',
    'src/ui/DatePicker.tsx',
    'tomorrowDayName(now, locale, weekend)',
    'tomorrowDayName(now, locale)',
  ),
  one(
    'wrap-up-forgets-the-weekend',
    '> Wrap up',
    `${DAY}WrapUpDialog.tsx`,
    'nextWorkingDay(day, weekend)',
    'nextWorkingDay(day)',
  ),
  one(
    'the-bell-forgets-the-weekend',
    'Sunday and Monday off: Tuesday comes next',
    'src/ui/shell/NotificationsPanel.tsx',
    'tomorrowDayName(now, locale, weekend)',
    'tomorrowDayName(now, locale)',
  ),
  one(
    'my-day-marks-thursday-for-ever',
    '> My day marks the day the workspace set, and Thursday until it sets one',
    `${REVIEW}WeekDoor.tsx`,
    'isReviewDay(day, useReviewDay())',
    'isReviewDay(day)',
  ),
  one(
    'later-names-thursday',
    '> Later names that day, in both languages',
    `${REVIEW}WeeklyReview.tsx`,
    't(`settings.values.work.review_day.${reviewDay}`)',
    "t('settings.values.work.review_day.thursday')",
  ),
  one(
    'the-sign-in-page-says-fifteen',
    DOOR,
    `${ORG}PasswordDoor.tsx`,
    't(`sign_in.password.error.${error}`, { minutes })',
    't(`sign_in.password.error.${error}`, { minutes: 15 })',
  ),
  one(
    'choose-a-new-password-says-fifteen',
    '> on Choose a new password and on My profile',
    `${ORG}SetPassword.tsx`,
    't(`sign_in.password.error.${error}`, { minutes })',
    't(`sign_in.password.error.${error}`, { minutes: 15 })',
  ),
  one(
    'a-team-is-offered-its-own-lock',
    '> none of the three offers a department of its own; another setting still does',
    CARD,
    'FOR_EVERYONE.includes(def.key) ? null : (',
    'def.key === ARABIC_KEY ? null : (',
  ),
  one(
    'the-lock-does-not-say-how-far-it-goes',
    'Wrong passwords (3 to 10)',
    EDITOR,
    'RANGED.includes(settingKey)',
    'RANGED.includes(k)',
  ),
  one(
    'the-days-off-stand-in-the-order-they-were-clicked',
    '> the days off are kept in the order of the week, whatever order they are ticked in',
    EDITOR,
    'choices.filter((x) => (x === e ? on : list.includes(x)))',
    '(on ? [...list, e] : list.filter((x) => x !== e))',
  ),
  one(
    'the-log-says-the-review-day-raw',
    '> the Settings log says the three in words, in both languages',
    'src/ui/record/diff-words.ts',
    'if (own(value)) return own(value)!;',
    '',
  ),
  one(
    'the-log-says-the-lock-raw',
    '> the Settings log says the three in words, in both languages',
    'src/ui/record/diff-words.ts',
    '`settings.fields.${k}`',
    '`settings.boxes.${k}`',
  ),
];
