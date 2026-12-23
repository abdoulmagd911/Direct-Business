'use client';
// How long a locked e-mail waits (auth.sign_in_lock, Settings › People & access; Landing 83), for the words of the
// sign-in page and of My profile → Change password. Its own small context, apart from app-flags.tsx: the sign-in page
// loads this and none of the app's own switches.
import { createContext, use, type ReactNode } from 'react';
import { DEFAULT_LOCK_MINUTES } from './week';

const Minutes = createContext(DEFAULT_LOCK_MINUTES);

export function LockMinutesProvider({ minutes, children }: { minutes?: number; children: ReactNode }) {
  return <Minutes value={minutes ?? DEFAULT_LOCK_MINUTES}>{children}</Minutes>;
}

/** The minutes a locked e-mail waits, as the workspace set them. */
export const useLockMinutes = (): number => use(Minutes);
