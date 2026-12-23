// The first day of the week, as the workspace set it (Settings › Work, "Week starts on": work.week_starts_on).
// The setting holds the day's name; the screens count with its weekday number (0 Sunday … 6 Saturday), the same
// number the database's own week uses (my.week_start, measure.week_start, my.next_week_day). Landing 71, R31.

/** The days the setting offers (the registry's own list, src/modules/tasks/module.ts). */
export const WEEK_STARTS = ['saturday', 'sunday', 'monday'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];
/** A weekday number: 0 Sunday … 6 Saturday. */
export type WeekStartDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** What the screens use until the setting has been read, and the registry's own default. */
export const DEFAULT_WEEK_START: WeekStart = 'sunday';

const DAY_OF: Record<WeekStart, WeekStartDay> = { saturday: 6, sunday: 0, monday: 1 };

/** The setting as stored, or the default when it says nothing the screens know. */
export const readWeekStart = (stored: unknown): WeekStart =>
  WEEK_STARTS.find((d) => d === stored) ?? DEFAULT_WEEK_START;

/** The days of the week by their weekday number, as the settings store them (Landing 83). */
export const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

/** Settings › Work, "Weekend days" and "Weekly review day": the registry's own defaults, used until they are read. */
export const DEFAULT_WEEKEND: readonly WeekDay[] = ['friday', 'saturday'];
export const DEFAULT_REVIEW_DAY: WeekDay = 'thursday';

export const weekDayNumber = (day: WeekDay): WeekStartDay => WEEK_DAYS.indexOf(day) as WeekStartDay;

/** The weekend as stored, or the default when it holds no day, or leaves no working day. */
export function readWeekend(stored: unknown): readonly WeekDay[] {
  const days = Array.isArray(stored) ? WEEK_DAYS.filter((d) => stored.includes(d)) : [];
  return days.length && days.length < WEEK_DAYS.length ? days : DEFAULT_WEEKEND;
}

export const readReviewDay = (stored: unknown): WeekDay => WEEK_DAYS.find((d) => d === stored) ?? DEFAULT_REVIEW_DAY;

/** The weekend as weekday numbers, for the screens that count days. */
export type Weekend = readonly WeekStartDay[];
export const DEFAULT_WEEKEND_NUMBERS: Weekend = DEFAULT_WEEKEND.map(weekDayNumber);

/** The minutes an e-mail stays locked (auth.sign_in_lock), as the sign-in page says them; the registry's default. */
export const DEFAULT_LOCK_MINUTES = 15;

/** The weekday number of the first day of the week. */
export const weekStartDay = (start: WeekStart): WeekStartDay => DAY_OF[start];
