// The values the screens count with, which an admin sets by clicks in Settings (Landing 84). One place holds what each
// starts at: the modules' settings take their defaults from here, and the screens use the same until the setting is read.

/** The months by name, as the setting stores the one the appraisal year starts in. */
export const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

/** A time of day, 24-hour HH:MM. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Settings › Work, "Quick times": the chips under Pick a day, the morning, the end of the day and Later today. */
export type QuickTimes = { chips: readonly string[]; morning: string; day_ends: string; later_hours: number };
/** Settings › App, "Snooze a notice": the hour it comes back, how long "For a week" is, and the longest snooze. */
export type SnoozeRule = { back_at: string; week_days: number; longest_days: number };
/** Settings › Work, "Done tasks to log as achievements": a partner's, and the priorities that count. */
export type AchievementNudge = { partner: boolean; priorities: readonly string[] };

export type Rules = {
  /** How many tasks each group of Today's Three holds. */
  three_each: number;
  /** From how many days before its due day a task is urgent. */
  urgent_days: number;
  nudge: AchievementNudge;
  times: QuickTimes;
  snooze: SnoozeRule;
  /** The first year that can be opened, planned or dated (Settings › Targets). */
  first_year: number;
  /** The day the appraisal year that holds today starts, as the database works it out (Settings › Targets, V743). */
  appraisal_start: string | null;
  /** From how many days the figures read from Payments are called "not refreshed". */
  stale_days: number;
};

export const START_RULES: Rules = {
  three_each: 3,
  urgent_days: 2,
  nudge: { partner: true, priorities: ['high'] },
  times: { chips: ['08:00', '09:00', '12:00', '15:00', '17:00'], morning: '09:00', day_ends: '17:30', later_hours: 3 },
  snooze: { back_at: '08:00', week_days: 7, longest_days: 30 },
  first_year: 2024,
  appraisal_start: null,
  stale_days: 2,
};

const whole = (v: unknown, start: number, low: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= low ? v : start;
const time = (v: unknown, start: string): string => (typeof v === 'string' && TIME.test(v) ? v : start);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The values as api.app_settings answers them; a part that did not arrive, or is not what it should be, starts as it was. */
export function readRules(answer: Record<string, unknown>): Rules {
  const s = START_RULES;
  const times = obj(answer['work.quick_times']);
  const snooze = obj(answer['notify.snooze']);
  const nudge = obj(answer['work.achievement_nudge']);
  const chips = Array.isArray(times.chips) ? times.chips.filter((c): c is string => TIME.test(String(c))) : [];
  const start = answer['perf.appraisal_start'];
  return {
    three_each: whole(answer['work.todays_three_each'], s.three_each, 1),
    urgent_days: whole(answer['work.urgent_within_days'], s.urgent_days, 0),
    nudge: {
      partner: typeof nudge.partner === 'boolean' ? nudge.partner : s.nudge.partner,
      priorities: Array.isArray(nudge.priorities) ? nudge.priorities.map(String) : s.nudge.priorities,
    },
    times: {
      // the earliest first, whatever order they were added in
      chips: chips.length ? [...chips].sort() : s.times.chips,
      morning: time(times.morning, s.times.morning),
      day_ends: time(times.day_ends, s.times.day_ends),
      later_hours: whole(times.later_hours, s.times.later_hours, 1),
    },
    snooze: {
      back_at: time(snooze.back_at, s.snooze.back_at),
      week_days: whole(snooze.week_days, s.snooze.week_days, 1),
      longest_days: whole(snooze.longest_days, s.snooze.longest_days, 1),
    },
    first_year: whole(answer['overview.first_year'], s.first_year, 1),
    appraisal_start: typeof start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : s.appraisal_start,
    stale_days: whole(answer['finance.payments_stale_days'], s.stale_days, 0),
  };
}
