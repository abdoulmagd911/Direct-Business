import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { dirOf } from '@/core/prefs';
import { serverAccent, serverPrefs } from '@/core/prefs/effective';
import { START_LOOK, accentCss, offered } from '@/core/prefs/look';
import { getMe } from '@/core/auth/get-me';
import { getAppSettings } from '@/core/settings/app';
import { Hydrated } from '@/core/auth/Hydrated';
import { DirectionProvider } from '@/ui/Direction';
import { fontClassNames } from '@/ui/fonts';
import '@/ui/globals.css';

// The tab icon is the orange mark on a slate rounded square: src/app/icon.svg (32), favicon.ico (16 + 32) and
// apple-icon.png (180) — Next serves them at /icon.svg, /favicon.ico and /apple-icon.png and lists them in <head>.
// The tab's title (Landing 34, items 36–38): "<Page> · Direct Corporate" — the workspace's name in the language on
// screen (`app.short`: «دايركت للشركات» in Arabic), never the old department word.
export async function generateMetadata(): Promise<Metadata> {
  const name = (await getTranslations())('app.short');
  return { title: { default: name, template: `%s · ${name}` } };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export const dynamic = 'force-dynamic';

/**
 * The root layout sets theme, density, language and direction on <html> from the person's
 * preferences BEFORE the first paint — no flash of the wrong theme (A5, A13).
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  // one api.me() per request (cached; null on the door) — the profile's theme and density stand in for a missing cookie
  const [store, app, answer] = await Promise.all([cookies(), getAppSettings(), getMe().catch(() => null)]);
  const me = answer?.status === 'ok' ? answer : null;
  // signed in, the language follows the Arabic switch (ACC-139): a cookie saying Arabic is ignored while it is off;
  // on the door the cookie stands (F205)
  const prefs = serverPrefs(me, app, (n) => store.get(n)?.value);
  const locale = await getLocale();
  const messages = await getMessages();
  return (
    <html
      lang={locale}
      dir={dirOf(prefs)}
      data-theme={prefs.theme}
      data-density={prefs.density}
      data-accent={serverAccent(me, app, (n) => store.get(n)?.value)}
      className={fontClassNames}
      suppressHydrationWarning
    >
      <head>
        {/* the accents an admin offers, worked out for Light and Dark (V675): in the page before its first paint */}
        <style data-accents dangerouslySetInnerHTML={{ __html: accentCss(offered(app.look ?? START_LOOK)) }} />
      </head>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Riyadh">
          <DirectionProvider dir={dirOf(prefs)}>{children}</DirectionProvider>
          <Hydrated />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
