import type { ReactNode } from 'react';
import { getAppSettings } from '@/core/settings/app';
import { LockMinutesProvider } from '@/core/settings/lock-minutes';
import '@/ui/door.css';

/**
 * The pages outside the shell (sign in, choose a new password) share the door's stylesheet (V213), and say how long a
 * locked e-mail waits as the workspace set it (Landing 83).
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const app = await getAppSettings();
  return <LockMinutesProvider minutes={app.lock_minutes}>{children}</LockMinutesProvider>;
}
