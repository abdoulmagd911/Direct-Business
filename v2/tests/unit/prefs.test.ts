// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PREF_DEFS,
  SYNCED_COOKIE,
  applyPrefsToDocument,
  dirOf,
  ownChoice,
  prefsFrom,
  readPrefs,
  readTheme,
  setPref,
  DEFAULT_THEMES,
  THEMES,
} from '@/core/prefs';
import { serverPrefs } from '@/core/prefs/effective';
import type { AppSettings } from '@/core/settings/app';

describe('core/prefs — the only browser storage (A13)', () => {
  beforeEach(() => {
    for (const d of Object.values(PREF_DEFS)) document.cookie = `${d.cookie}=; max-age=0; path=/`;
    document.cookie = `${SYNCED_COOKIE}=; max-age=0; path=/`;
  });

  it('defaults: Light theme, comfortable, pinned, English, automatic direction', () => {
    expect(prefsFrom(() => undefined)).toEqual({
      theme: 'light',
      density: 'comfortable',
      drawer: 'pinned',
      locale: 'en',
      dir: 'auto',
    });
  });

  it('an unknown value falls back to the default instead of leaking into the page', () => {
    expect(prefsFrom((n) => (n === 'v2.theme' ? 'neon' : undefined)).theme).toBe('light');
  });

  it('setPref refuses a value outside the allow-list', () => {
    // @ts-expect-error — the point of the test
    expect(() => setPref('theme', 'neon')).toThrow();
  });

  it('setPref writes the cookie, mirrors it on <html> and notifies subscribers', () => {
    let notified = 0;
    window.addEventListener('v2:prefs', () => notified++);
    setPref('theme', 'dark');
    setPref('density', 'compact');
    expect(readPrefs().theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(notified).toBe(2);
  });

  it('a cross-fade that paints late does not bring an older look back', () => {
    const doc = document as unknown as { startViewTransition?: (run: () => void) => unknown };
    const late: (() => void)[] = [];
    document.documentElement.dataset.theme = 'light';
    doc.startViewTransition = (run) => late.push(run);
    try {
      setPref('theme', 'dark');
      setPref('theme', 'light'); // the Undo, before the first fade has painted
      for (const run of late) run();
    } finally {
      delete doc.startViewTransition;
    }
    expect(late.length, 'the first change fades').toBe(1);
    expect(document.documentElement.dataset.theme, 'the last look asked for is the one worn').toBe('light');
  });

  it('direction follows the locale; the development override wins outside production', () => {
    expect(dirOf(prefsFrom(() => undefined))).toBe('ltr');
    expect(dirOf({ ...prefsFrom(() => undefined), locale: 'ar' })).toBe('rtl');
    expect(dirOf({ ...prefsFrom(() => undefined), dir: 'rtl' })).toBe('rtl');
    applyPrefsToDocument({ ...prefsFrom(() => undefined), dir: 'rtl' });
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
  });

  it('a value PrefsSync cached is not a choice: the profile still wins, and so does a later change (QA-210)', () => {
    setPref('theme', 'dark', { cache: true });
    const get = (n: string) => document.cookie.match(new RegExp(`(?:^|; )${n.replace(/\./g, '\\.')}=([^;]*)`))?.[1];
    expect(ownChoice('theme', get), 'a cached value is no choice').toBe(false);
    const me = { profile: { theme: 'light', density: null, locale: null } } as never;
    const app: AppSettings = {
      arabic_enabled: false,
      default_theme: 'dark',
      default_density: 'comfortable',
      default_start_page: null,
      week_starts_on: 'sunday',
      sign_in_one_answer: false,
    };
    expect(serverPrefs(me, app, get).theme, 'the profile beats the cache').toBe('light');
    setPref('theme', 'direct');
    expect(ownChoice('theme', get), 'a value written as a choice is still only a cookie').toBe(true);
    expect(
      serverPrefs(me, app, get).theme,
      'a signed-in person always gets the profile: one source, the same in every tab and browser',
    ).toBe('light');
    const noProfile = { profile: null } as never;
    expect(serverPrefs(noProfile, app, get).theme, 'no profile: the admin default').toBe('dark');
    expect(serverPrefs(null, app, get).theme, 'at the door nobody has a profile: this browser’s own value stands').toBe(
      'direct',
    );
  });
});

describe('five themes: Light, Dark, Direct, Turquoise and System (Landing 31; Colorful stays retired, V636)', () => {
  const app = (theme: 'light' | 'dark' | 'direct') =>
    ({
      arabic_enabled: false,
      default_theme: theme,
      default_density: 'comfortable',
      default_start_page: null,
    }) as never;

  it('offers exactly Light, Dark, Direct, Turquoise and System, and the registry default is Light', () => {
    expect([...THEMES]).toEqual(['light', 'dark', 'direct', 'turquoise', 'system']);
    expect(PREF_DEFS.theme.default).toBe('light');
  });

  it('an admin may set Light, Dark or Direct as the default: Turquoise is opt-in and System a personal choice', () => {
    expect([...DEFAULT_THEMES]).toEqual(['light', 'dark', 'direct']);
    expect(THEMES).not.toContain('colorful');
  });

  it('Turquoise and System are read as themselves from a profile', () => {
    expect(readTheme('turquoise')).toBe('turquoise');
    expect(readTheme('system')).toBe('system');
  });

  it('before sign-in: the theme last used on this device, or the device’s own on a first visit', () => {
    const none = () => undefined;
    expect(serverPrefs(null, app('dark'), none).theme, 'a first visit follows the device').toBe('system');
    const last = (n: string) => (n === 'v2.theme' ? 'direct' : n === 'v2.synced' ? 'theme' : undefined);
    expect(serverPrefs(null, app('dark'), last).theme, 'the theme last used here, even as a cache').toBe('direct');
    const own = (n: string) => (n === 'v2.theme' ? 'turquoise' : undefined);
    expect(serverPrefs(null, app('light'), own).theme, 'a choice made on this device').toBe('turquoise');
  });

  it('a theme saved while Colorful was offered reads as Light, and nothing else changes', () => {
    expect(readTheme('colorful')).toBe('light');
    expect(readTheme('dark')).toBe('dark');
    expect(readTheme('direct')).toBe('direct');
    expect(readTheme('neon')).toBeNull();
    expect(readTheme(null)).toBeNull();
  });

  it('a signed-in person whose saved theme is colorful is served Light, whatever the admin default is', () => {
    const get = () => undefined;
    const me = { profile: { theme: 'colorful', density: null, locale: null } } as never;
    expect(serverPrefs(me, app('dark'), get).theme).toBe('light');
  });

  it('a browser cookie holding colorful is no theme at the door either: it reads as the default', () => {
    const get = (n: string) => (n === 'v2.theme' ? 'colorful' : undefined);
    expect(prefsFrom(get).theme).toBe('light');
  });
});
