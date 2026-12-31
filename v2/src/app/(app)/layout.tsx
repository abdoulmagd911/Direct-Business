import type { ReactNode } from 'react';
import { getMe } from '@/core/auth/get-me';
import { MeProvider } from '@/core/auth/me-context';
import { requireMe } from '@/core/auth/require-me';
import { DbError } from '@/core/db/errors';
import { effectiveLook, effectivePrefs } from '@/core/prefs/effective';
import { START_LOOK } from '@/core/prefs/look';
import { getAppSettings } from '@/core/settings/app';
import { LockMinutesProvider } from '@/core/settings/lock-minutes';
import { AppFlagsProvider } from '@/core/settings/app-flags';
import { AppShell } from '@/ui/shell/AppShell';
import { LayoutTransient } from '@/ui/shell/LayoutTransient';
import { PrefsSync } from '@/ui/shell/PrefsSync';

export const dynamic = 'force-dynamic';

// Only an allowed person gets the shell (P3-3) and its pages: the gate is core/auth/require-me.ts (A5).
export default async function AppLayout({ children }: { children: ReactNode }) {
  // The person read is the one that fails transiently (the gateway holds it and gives up, F131/F163): probe it
  // first, so a transient failure renders a retryable state here instead of throwing the whole page to the root
  // crash page. getMe is cached per request, so requireMe below reuses this read — it is not a second call.
  // "No session" is not a failure: getMe returns null for it and requireMe redirects to sign-in, as before.
  try {
    await getMe();
  } catch (e) {
    if (e instanceof DbError && e.kind === 'Unavailable') return <LayoutTransient />;
    throw e;
  }
  const [me, app] = await Promise.all([requireMe(), getAppSettings()]);
  // what this person should see — the language by the one rule (personLocale): the cookies are only its cache, and
  // PrefsSync brings them in line (after an admin turns Arabic on or off, that is what draws the app again)
  const prefs = effectivePrefs(me, app);
  const { accent } = effectiveLook(me, app);
  return (
    // the menu's order an admin chose rides with the person: every menu is cut from the two together (V894)
    <MeProvider me={{ ...me, menu_order: app.menu_order }}>
      {/* whether Arabic is on, for the language choice (the profile menu, Settings → App) — Landing 34 */}
      {/* and the first day of the week, for the calendars and the weekly review's door — Landing 71 */}
      {/* and the weekend, the review day and how long a locked e-mail waits — Landing 83 */}
      {/* and the values the screens count with: the time chips, the snooze, the first year — Landing 84 */}
      {/* and the look: the modes and accents offered, and the accent this person wears — Landing 80 */}
      <AppFlagsProvider
        arabicEnabled={app.arabic_enabled}
        weekStartsOn={app.week_starts_on}
        weekendDays={app.weekend_days}
        reviewDay={app.review_day}
        look={app.look ?? START_LOOK}
        accent={accent}
        rules={app.rules}
      >
        <PrefsSync {...prefs} accent={accent} />
        <LockMinutesProvider minutes={app.lock_minutes}>
          <AppShell>{children}</AppShell>
        </LockMinutesProvider>
      </AppFlagsProvider>
    </MeProvider>
  );
}
