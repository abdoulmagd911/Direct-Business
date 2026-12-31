import 'server-only';
import { cache } from 'react';
import { readTwice } from '@/core/db/retry';
import { serviceDb } from '@/core/db/service';
import { readTheme, type Theme } from '@/core/prefs';
import {
  DEFAULT_LOCK_MINUTES,
  DEFAULT_REVIEW_DAY,
  DEFAULT_WEEKEND,
  DEFAULT_WEEK_START,
  readReviewDay,
  readWeekStart,
  readWeekend,
  type WeekDay,
  type WeekStart,
} from './week';
import { START_RULES, readRules, type Rules } from './rules';
import { START_LOOK, lookOf, type Look } from '@/core/prefs/look';

/**
 * The app-wide settings every page needs before it knows who is asking (ACC-090/091, ACC-129/139): the admin's default
 * theme and density (a person without their own choice gets them), the default start page, and whether Arabic is on
 * (V122 — the switch shows only then, and a locale cookie saying Arabic is ignored while it is off).
 *
 * The first day of the week rides with them (Landing 71, R31): the calendars and the weekly review's door read it here.
 *
 * They come from `api.app_settings()` (V182, QA-207): the keys as they stand today, the same for everyone. The server
 * reads them with its own key, so the sign-in page knows whether Arabic is on before anyone has signed in — someone not
 * signed in reaches nothing in the database (M87). When it cannot be reached the registry's defaults apply, so nothing
 * is invented and the screens behave as before. One read per request (React's cache).
 */
export type AppSettings = {
  arabic_enabled: boolean;
  default_theme: Theme;
  default_density: 'comfortable' | 'compact';
  default_start_page: string | null;
  /** Settings › Work, "Week starts on" (work.week_starts_on), as it stands today. */
  week_starts_on: WeekStart;
  /** Settings › Work, "Weekend days" and "Weekly review day" (Landing 83), as they stand today. */
  weekend_days?: readonly WeekDay[];
  review_day?: WeekDay;
  /** How many minutes a locked e-mail waits (auth.sign_in_lock, Landing 83): the sign-in page says it. */
  lock_minutes?: number;
  /**
   * Settings › People & access (auth.sign_in_one_answer, Landing 72): the door answers an e-mail that is not
   * listed or is switched off exactly as it answers a wrong password. Off when the database cannot be reached: the
   * door then reads as it was drawn.
   */
  sign_in_one_answer: boolean;
  /** The modes and accents offered, and what each person may change (Settings → Look, Landing 80). */
  look?: Look;
  /** The values the screens count with (Landing 84): the time chips, the snooze, the first year and the rest. */
  rules?: Rules;
  /** The menu's order an admin chose, as page keys (Settings › Modules, V894). Empty: the starting order. */
  menu_order?: readonly string[];
};

export const APP_DEFAULTS: AppSettings = {
  arabic_enabled: false,
  default_theme: 'light',
  default_density: 'comfortable',
  default_start_page: null,
  week_starts_on: DEFAULT_WEEK_START,
  weekend_days: DEFAULT_WEEKEND,
  review_day: DEFAULT_REVIEW_DAY,
  lock_minutes: DEFAULT_LOCK_MINUTES,
  sign_in_one_answer: false,
  look: START_LOOK,
  rules: START_RULES,
};

const readMenuOrder = (v: unknown): readonly string[] =>
  Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];

const DENSITIES = new Set(['comfortable', 'compact']);

export const getAppSettings = cache(async (): Promise<AppSettings> => {
  try {
    // tried once more when the call failed on its way (Landing 34): a single stalled read answered with the
    // defaults — Arabic off — and the whole app silently fell back to English for that request
    const db = serviceDb();
    const { data, error } = await readTwice(() => db.rpc('app_settings'));
    if (error || !data || typeof data !== 'object') return APP_DEFAULTS;
    const v = data as Record<string, unknown>;
    const theme = v['app.default_theme'];
    const density = v['app.default_density'];
    const start = v['app.default_start_page'];
    const lock = v['auth.sign_in_lock_minutes'];
    return {
      arabic_enabled: v['app.arabic_enabled'] === true,
      default_theme: readTheme(typeof theme === 'string' ? theme : null) ?? 'light',
      default_density:
        typeof density === 'string' && DENSITIES.has(density)
          ? (density as AppSettings['default_density'])
          : 'comfortable',
      default_start_page: typeof start === 'string' && start ? start : null,
      week_starts_on: readWeekStart(v['work.week_starts_on']),
      weekend_days: readWeekend(v['work.weekend_days']),
      review_day: readReviewDay(v['work.review_day']),
      lock_minutes: typeof lock === 'number' && lock > 0 ? lock : DEFAULT_LOCK_MINUTES,
      sign_in_one_answer: v['auth.sign_in_one_answer'] === true,
      look: lookOf(v['app.look']),
      rules: readRules(v),
      menu_order: readMenuOrder(v['app.menu_order']),
    };
  } catch {
    return APP_DEFAULTS;
  }
});
