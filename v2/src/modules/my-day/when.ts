import { formatDate } from '@/core/i18n/format';
import { START_RULES, type QuickTimes, type SnoozeRule } from '@/core/settings/rules';
import { DEFAULT_WEEKEND_NUMBERS, type WeekStartDay, type Weekend } from '@/core/settings/week';
import { isWeekend, nextWorkingDay } from './logic';

/**
 * The "When" of a Reminder or a Follow up (productivity stage 2): three usual answers and a day of one's own, in
 * Riyadh time, 24-hour (V40, D20). A `When` is a Riyadh day and a time of day; the instant sent to the server is that
 * day and time at UTC+3 (Riyadh has no daylight saving).
 */
export type When = { day: string; time: string };
export type WhenKey = 'later_today' | 'tomorrow' | 'next_week' | 'pick';
export const WHEN_KEYS: WhenKey[] = ['later_today', 'tomorrow', 'next_week', 'pick'];

/**
 * The times a chip stands for (Settings › Work, "Quick times", Landing 84): the chips under Pick a day, the morning a
 * Tomorrow or Next week reminder fires, how much later Later today is, and the end of the day it never goes past. The
 * screens hand in what the admin set (useRules); outside the app each is what it starts at.
 */
const TIMES = START_RULES.times;
/** Later today needs at least this long before the end of the day, or it is not offered. */
const LATER_AT_LEAST = 5;

const RIYADH_MS = 3 * 3600 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Riyadh's day and minutes since midnight, from an instant. */
export function riyadhNow(now: Date): { day: string; minutes: number } {
  const d = new Date(now.getTime() + RIYADH_MS);
  return { day: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** One hour on, to the minute (V643 (2)): Snooze always offers it, because Later today is not offered late in the day. */
export function inOneHour(now: Date): When {
  const t = new Date(Math.ceil(now.getTime() / 60_000) * 60_000 + 3_600_000);
  const { day, minutes } = riyadhNow(t);
  return { day, time: toHhmm(minutes) };
}

/** Some hours on, or the end of the working day if that comes first; not offered when too little of the day is left. */
export function laterToday(now: Date, times: QuickTimes = TIMES): When | null {
  const { day, minutes } = riyadhNow(now);
  const target = Math.min(minutes + times.later_hours * 60, toMinutes(times.day_ends));
  return target - minutes >= LATER_AT_LEAST ? { day, time: toHhmm(target) } : null;
}

/** The next working day in the morning: the first outside the weekend the workspace set (Landing 83). */
export const tomorrow = (now: Date, weekend: Weekend = DEFAULT_WEEKEND_NUMBERS, times: QuickTimes = TIMES): When => ({
  day: nextWorkingDay(riyadhNow(now).day, weekend),
  time: times.morning,
});

/**
 * The first day of the week after the next working day, in the morning (QA-566, the Architect's ruling of 14 Oct): Next week is
 * the week AFTER Tomorrow's, so it is always later than Tomorrow. With the week starting on Sunday: on a Thursday, a
 * Friday and a Saturday Tomorrow is already the Sunday that starts a new week, and Next week is the Sunday after it.
 * Mirrors my.next_week_day, which reads the setting work.week_starts_on — so this takes the same day (Landing 71, R31:
 * it was always Sunday here, whatever the setting said).
 */
export function nextWeek(
  now: Date,
  weekStart: WeekStartDay = 0,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
  times: QuickTimes = TIMES,
): When {
  return { day: nextWeekDay(riyadhNow(now).day, weekStart, weekend), time: times.morning };
}

/**
 * The same day for a Riyadh day given as "2026-10-15": Wrap up names it on its Next week choice. A week that starts
 * on a weekend day (a Saturday) begins its work on the first working day after it, as the database says.
 */
export function nextWeekDay(
  day: string,
  weekStart: WeekStartDay = 0,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
): string {
  const d = new Date(`${nextWorkingDay(day, weekend)}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() !== weekStart);
  while (isWeekend(d, weekend)) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Whether the next working day is the next calendar day (it is not on the last working day before the weekend, nor inside it). */
export function tomorrowIsPlain(day: string, weekend: Weekend = DEFAULT_WEEKEND_NUMBERS): boolean {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10) === nextWorkingDay(day, weekend);
}

/**
 * What the Tomorrow choice is called when the next working day is not literally tomorrow (the Architect's ruling of
 * 14 Oct): the day's own name, "Sunday" (Arabic "الأحد"), on a Thursday, a Friday and a Saturday. On the other days
 * `null`, and the word stays "Tomorrow". The date sits beside it as before. Used by the Wrap up sheet and its Save line,
 * the When chips and Snooze.
 */
export function tomorrowDayNameOf(
  day: string,
  locale: 'en' | 'ar',
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
): string | null {
  if (tomorrowIsPlain(day, weekend)) return null;
  return formatDate(`${nextWorkingDay(day, weekend)}T12:00:00+03:00`, locale, {
    weekday: 'long',
    day: undefined,
    month: undefined,
    year: undefined,
  });
}

/** The same, from an instant. */
export const tomorrowDayName = (
  now: Date,
  locale: 'en' | 'ar',
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
): string | null => tomorrowDayNameOf(riyadhNow(now).day, locale, weekend);

/** The bell's snooze "until tomorrow": the hour set in Settings (Landing 84), Riyadh time, on the next working day (the Architect's ruling of 15 Oct), so a Thursday lands on Sunday, not on the weekend. */
export const snoozeUntilTomorrow = (
  now: Date,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
  rule: SnoozeRule = START_RULES.snooze,
): Date => new Date(`${nextWorkingDay(riyadhNow(now).day, weekend)}T${rule.back_at}:00+03:00`);

/**
 * The Riyadh day "For a week" lands on (the Architect's ruling of 15 Oct): the days set in Settings
 * (Landing 84; seven at the start) from `day`, or the first working day
 * after it when that falls on the weekend: with Friday and Saturday off, a Friday snoozes to the Sunday after.
 */
export function weekOutDay(
  day: string,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
  rule: SnoozeRule = START_RULES.snooze,
): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + rule.week_days);
  while (isWeekend(d, weekend)) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The bell's snooze "for a week": that day, at the hour a snoozed notice comes back. */
export const snoozeForAWeek = (
  now: Date,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
  rule: SnoozeRule = START_RULES.snooze,
): Date => new Date(`${weekOutDay(riyadhNow(now).day, weekend, rule)}T${rule.back_at}:00+03:00`);

/** The When a chip names; Pick a day takes the person's own day and time. Later today is null when it is not offered. */
export function whenFor(
  key: WhenKey,
  now: Date,
  pick?: When,
  weekStart: WeekStartDay = 0,
  weekend: Weekend = DEFAULT_WEEKEND_NUMBERS,
  times: QuickTimes = TIMES,
): When | null {
  if (key === 'later_today') return laterToday(now, times);
  if (key === 'tomorrow') return tomorrow(now, weekend, times);
  if (key === 'next_week') return nextWeek(now, weekStart, weekend, times);
  return pick ?? tomorrow(now, weekend, times);
}

/** The instant the server is sent: the Riyadh day and time at UTC+3. */
export const instantOf = (w: When): string => `${w.day}T${w.time}:00+03:00`;

export const hasPassed = (w: When, now: Date): boolean => Date.parse(instantOf(w)) <= now.getTime();
