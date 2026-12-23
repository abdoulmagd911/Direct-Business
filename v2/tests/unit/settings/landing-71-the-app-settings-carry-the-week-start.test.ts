/**
 * Landing 71 — the app-wide settings read carries the week start (the November review, R31). Every page's layout
 * reads api.app_settings() once and hands the screens what it says: the week start the admin set, Sunday when the
 * read says nothing the screens know, and Sunday — with the other defaults — when the database cannot be reached.
 * The database's part: WEEK-01. Sabotage: tests/sabotage/landing-71.mjs "l71-the-settings-read-drops-the-week-start".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { answer } = vi.hoisted(() => ({ answer: { data: null as unknown, error: null as unknown } }));
vi.mock('server-only', () => ({}));
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), cache: (fn: unknown) => fn }));
vi.mock('@/core/db/service', () => ({ serviceDb: () => ({ rpc: () => Promise.resolve(answer) }) }));

const { getAppSettings, APP_DEFAULTS } = await import('../../../src/core/settings/app');

const SAID = {
  'app.arabic_enabled': false,
  'app.default_theme': 'light',
  'app.default_density': 'comfortable',
  'app.default_start_page': 'my_day',
};

describe('Landing 71 · the app settings carry the week start (R31)', () => {
  beforeEach(() => {
    answer.data = null;
    answer.error = null;
  });

  it('the week start the admin set is what the pages are handed', async () => {
    answer.data = { ...SAID, 'work.week_starts_on': 'monday' };
    expect((await getAppSettings()).week_starts_on).toBe('monday');
    answer.data = { ...SAID, 'work.week_starts_on': 'saturday' };
    expect((await getAppSettings()).week_starts_on).toBe('saturday');
    // the settings it always carried are read as before
    expect(await getAppSettings()).toMatchObject({ arabic_enabled: false, default_start_page: 'my_day' });
  });

  it('a read that says nothing the screens know, or does not answer, is Sunday', async () => {
    answer.data = { ...SAID };
    expect((await getAppSettings()).week_starts_on, 'an older database: no such key').toBe('sunday');
    answer.data = { ...SAID, 'work.week_starts_on': 'someday' };
    expect((await getAppSettings()).week_starts_on, 'a day the screens do not know').toBe('sunday');
    answer.data = null;
    answer.error = { message: 'made up: not reached' };
    expect(await getAppSettings(), 'not reached: the defaults').toEqual(APP_DEFAULTS);
    expect(APP_DEFAULTS.week_starts_on).toBe('sunday');
  });
});
