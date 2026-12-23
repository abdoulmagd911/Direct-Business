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

/** The weekday number of the first day of the week. */
export const weekStartDay = (start: WeekStart): WeekStartDay => DAY_OF[start];
