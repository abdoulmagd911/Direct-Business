import { DEFAULT_REVIEW_DAY, weekDayNumber, type WeekDay, type WeekStartDay } from '@/core/settings/week';
import type { ReviewItem, WeeklyReviewAnswer } from './types';

/** Where a row leads: a task to its page, a note to its own page under My day. */
export const itemRoute = (i: Pick<ReviewItem, 'kind' | 'id' | 'number'>): string =>
  i.kind === 'task' && i.number ? `/tasks/${i.number}` : `/my-day/notes/${i.id}`;

/** A row's client, in the reader's language (the English name when there is no Arabic one). */
export const partnerName = (i: Pick<ReviewItem, 'partner_name_en' | 'partner_name_ar'>, locale: 'en' | 'ar') =>
  (locale === 'ar' ? i.partner_name_ar || i.partner_name_en : i.partner_name_en) ?? null;

/** Nothing at all this week: one empty state instead of four empty sections. */
export const weekIsEmpty = (a: WeeklyReviewAnswer): boolean =>
  a.done.total + a.slipped.total + a.next.total + a.notes.total === 0;

/** How many rows a list holds beyond those drawn (the read caps each list). */
export const moreThanShown = (list: { total: number; rows: unknown[] }): number =>
  Math.max(0, list.total - list.rows.length);

/**
 * The weekly review day (V632 Stage 3), from Settings › Work, "Weekly review day" (Landing 83; Thursday until an admin
 * says otherwise): `day` is Riyadh's date from the database (D20), never the browser's.
 */
export const isReviewDay = (day: string, reviewDay: WeekDay = DEFAULT_REVIEW_DAY): boolean =>
  new Date(`${day}T12:00:00Z`).getUTCDay() === weekDayNumber(reviewDay);

/**
 * FIX-29: the day the week of `day` starts on — the WeekDoor's dismiss key. The first day of the week is the setting
 * work.week_starts_on as a weekday number (Sunday, 0, unless the workspace says otherwise), the same day the review
 * page's own week starts on in the database (my.week_start). Landing 71, R31: it was always Sunday, so after an admin
 * moved the week start the dismissal lifted a day early or late.
 */
export const weekStartOf = (day: string, weekStart: WeekStartDay = 0): string => {
  const d = new Date(`${day}T12:00:00Z`);
  const start = new Date(d);
  start.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekStart + 7) % 7));
  return start.toISOString().slice(0, 10);
};
