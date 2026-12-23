'use client';
// The app-wide switches a piece of screen in the browser needs (Landing 34): whether Arabic is on, which decides
// whether the language choice is offered (the profile menu, the Arabic card in Settings), and the first day of the
// week (Landing 71, R31), which the calendars, the Next week choice and the weekly review's door count from. The
// (app) layout reads the settings on the server (getAppSettings) and hands them down here; after an admin saves one
// the page is refreshed, the layout answers again, and the screens follow at once, with no reload.
import { createContext, use, type ReactNode } from 'react';
import { START_LOOK, type Look } from '@/core/prefs/look';
import { DEFAULT_WEEK_START, weekStartDay, type WeekStart, type WeekStartDay } from './week';

const Flags = createContext<{ arabicEnabled: boolean; weekStartsOn: WeekStart; look: Look; accent: string }>({
  arabicEnabled: false,
  weekStartsOn: DEFAULT_WEEK_START,
  look: START_LOOK,
  accent: START_LOOK.default_accent,
});

export function AppFlagsProvider({
  arabicEnabled,
  weekStartsOn = DEFAULT_WEEK_START,
  look = START_LOOK,
  accent = look.default_accent,
  children,
}: {
  arabicEnabled: boolean;
  weekStartsOn?: WeekStart;
  look?: Look;
  /** The accent the person wears. */
  accent?: string;
  children: ReactNode;
}) {
  return <Flags value={{ arabicEnabled, weekStartsOn, look, accent }}>{children}</Flags>;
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

/** The modes and accents offered and what each person may change (Settings → Look): the starting look outside the app. */
export function useLook(): Look {
  return use(Flags).look;
}

/** The accent the person wears now: the small drawings of the modes are drawn in it. */
export function useWornAccent(): string {
  return use(Flags).accent;
}
