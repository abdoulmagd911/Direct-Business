'use client';
// The app-wide switches a piece of screen in the browser needs (Landing 34): today only whether Arabic is on, which
// decides whether the language choice is offered (the profile menu, the Arabic card in Settings). The (app) layout
// reads the settings on the server (getAppSettings) and hands them down here; after an admin saves the switch the
// page is refreshed, the layout answers again, and the choice appears — or goes — at once, with no reload.
import { createContext, use, type ReactNode } from 'react';
import { START_LOOK, type Look } from '@/core/prefs/look';

const Flags = createContext<{ arabicEnabled: boolean; look: Look; accent: string }>({
  arabicEnabled: false,
  look: START_LOOK,
  accent: START_LOOK.default_accent,
});

export function AppFlagsProvider({
  arabicEnabled,
  look = START_LOOK,
  accent = look.default_accent,
  children,
}: {
  arabicEnabled: boolean;
  look?: Look;
  /** The accent the person wears. */
  accent?: string;
  children: ReactNode;
}) {
  return <Flags value={{ arabicEnabled, look, accent }}>{children}</Flags>;
}

/** Whether Arabic is on (Settings → App → Arabic): the language choice is offered only then. Off outside the app. */
export function useArabicEnabled(): boolean {
  return use(Flags).arabicEnabled;
}

/** The modes and accents offered and what each person may change (Settings → Look): the starting look outside the app. */
export function useLook(): Look {
  return use(Flags).look;
}

/** The accent the person wears now: the small drawings of the modes are drawn in it. */
export function useWornAccent(): string {
  return use(Flags).accent;
}
