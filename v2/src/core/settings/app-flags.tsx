'use client';
// The app-wide switches a piece of screen in the browser needs (Landing 34): whether Arabic is on, which decides
// whether the language choice is offered (the profile menu, the Arabic card in Settings), and the first day of the
// week (Landing 71, R31), which the calendars, the Next week choice and the weekly review's door count from. The
// (app) layout reads the settings on the server (getAppSettings) and hands them down here; after an admin saves one
// the page is refreshed, the layout answers again, and the screens follow at once, with no reload.
import { createContext, use, useMemo, type ReactNode } from 'react';
import { START_LOOK, type Look } from '@/core/prefs/look';
import { START_RULES, type Rules } from './rules';
import {
  DEFAULT_REVIEW_DAY,
  DEFAULT_WEEKEND,
  DEFAULT_WEEK_START,
  weekDayNumber,
  weekStartDay,
  type WeekDay,
  type WeekStart,
  type WeekStartDay,
  type Weekend,
} from './week';

const Flags = createContext<{
  arabicEnabled: boolean;
  weekStartsOn: WeekStart;
  weekendDays: readonly WeekDay[];
  reviewDay: WeekDay;
  look: Look;
  accent: string;
  rules: Rules;
}>({
  arabicEnabled: false,
  weekStartsOn: DEFAULT_WEEK_START,
  weekendDays: DEFAULT_WEEKEND,
  reviewDay: DEFAULT_REVIEW_DAY,
  look: START_LOOK,
  accent: START_LOOK.default_accent,
  rules: START_RULES,
});

export function AppFlagsProvider({
  arabicEnabled,
  weekStartsOn = DEFAULT_WEEK_START,
  weekendDays = DEFAULT_WEEKEND,
  reviewDay = DEFAULT_REVIEW_DAY,
  look = START_LOOK,
  accent = look.default_accent,
  rules = START_RULES,
  children,
}: {
  arabicEnabled: boolean;
  weekStartsOn?: WeekStart;
  weekendDays?: readonly WeekDay[];
  reviewDay?: WeekDay;
  look?: Look;
  /** The accent the person wears. */
  accent?: string;
  /** The values the screens count with (Landing 84). */
  rules?: Rules;
  children: ReactNode;
}) {
  return <Flags value={{ arabicEnabled, weekStartsOn, weekendDays, reviewDay, look, accent, rules }}>{children}</Flags>;
}

/** Whether Arabic is on (Settings → App → Arabic): the language choice is offered only then. Off outside the app. */
export function useArabicEnabled(): boolean {
  return use(Flags).arabicEnabled;
}

/**
 * The first day of the week as a weekday number (0 Sunday … 6 Saturday), from Settings › Work, "Week starts on".
 * Sunday outside the app (the sign-in pages draw no calendar).
 */
export function useWeekStart(): WeekStartDay {
  return weekStartDay(use(Flags).weekStartsOn);
}

/** The weekend as weekday numbers, from Settings › Work, "Weekend days" (Landing 83): Tomorrow steps over it. */
export function useWeekend(): Weekend {
  const days = use(Flags).weekendDays;
  // the same list until the setting changes, so an effect that uses it is not run again on every draw
  return useMemo(() => days.map(weekDayNumber), [days]);
}

/** The weekly review day, from Settings › Work, "Weekly review day" (Landing 83). */
export function useReviewDay(): WeekDay {
  return use(Flags).reviewDay;
}

/** The modes and accents offered and what each person may change (Settings → Look): the starting look outside the app. */
export function useLook(): Look {
  return use(Flags).look;
}

/** The accent the person wears now: the small drawings of the modes are drawn in it. */
export function useWornAccent(): string {
  return use(Flags).accent;
}

/** The values the screens count with, as Settings holds them (Landing 84): what each starts at outside the app. */
export function useRules(): Rules {
  return use(Flags).rules;
}
