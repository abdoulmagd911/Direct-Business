/**
 * Landing 72 — sign-in hardening (the November review, R6). The door said which e-mails exist: "not on the team list"
 * and "switched off" before any password was checked, "that email and password don't match" only for a listed one.
 *  1. As drawn (the setting off, V213) nothing changes: the door says why.
 *  2. With "one answer" switched on (Settings › Organization & access) an e-mail that is not listed or is switched
 *     off hears what a wrong password hears — and "too many attempts" once it is locked — and no password is checked.
 *  3. A wrong password, a locked e-mail and a server that cannot be reached read as they did, either way.
 *  4. The emailed-code door, with one answer on, says "sent" to every e-mail and sends nothing to one it refused.
 *  5. The server reads the switch with the app-wide settings; a database it cannot reach leaves the door as drawn.
 * The database's part: LOCK-03 (the lock treats every e-mail alike) and LOCK-02. Every value is made up.
 * Sabotages: tests/sabotage/landing-72.mjs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    oneAnswer: false,
    check: 'allowed' as string,
    limited: null as string | null,
    refused: 'wrong_password' as string,
    authFails: true,
    calls: [] as string[],
    settings: { data: null as unknown, error: null as unknown },
  },
}));
vi.mock('server-only', () => ({}));
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), cache: (fn: unknown) => fn }));
vi.mock('next/headers', () => ({ headers: async () => ({ get: () => 'made-up agent' }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock('@/core/db/probe', () => ({ changeWithCurrent: vi.fn() }));
vi.mock('@/core/db/service', () => ({
  serviceDb: () => ({
    rpc: async (fn: string) => {
      state.calls.push(fn);
      if (fn === 'app_settings') return state.settings;
      if (fn === 'sign_in_password_check' || fn === 'sign_in_check') return { data: state.check, error: null };
      if (fn === 'sign_in_limited') return { data: state.limited, error: null };
      if (fn === 'sign_in_password_refused') return { data: state.refused, error: null };
      return { data: null, error: null };
    },
  }),
}));
vi.mock('@/core/db/server', () => ({
  serverDb: async () => ({
    auth: {
      signInWithPassword: async () => {
        state.calls.push('auth.signInWithPassword');
        return state.authFails
          ? { data: { session: null }, error: { code: 'invalid_credentials', status: 400 } }
          : { data: { session: { access_token: 'made-up' } }, error: null };
      },
      signInWithOtp: async () => {
        state.calls.push('auth.signInWithOtp');
        return { error: null };
      },
      signOut: async () => ({ error: null }),
    },
    rpc: async (fn: string) => {
      state.calls.push(fn);
      return { data: 'ok', error: null };
    },
  }),
}));

const { signInWithPassword } = await import('../../../src/core/auth/password-actions');
const { sendCode } = await import('../../../src/core/auth/actions');
const { getAppSettings } = await import('../../../src/core/settings/app');

const MAIL = 'test.stranger@example.test';
const PASSWORD = 'Made-Up-Pass-2026';
const SAID = {
  'app.arabic_enabled': false,
  'app.default_theme': 'light',
  'app.default_density': 'comfortable',
  'app.default_start_page': 'my_day',
  'work.week_starts_on': 'sunday',
};
const oneAnswer = (on: boolean) => {
  state.settings = { data: { ...SAID, 'auth.sign_in_one_answer': on }, error: null };
};

beforeEach(() => {
  state.check = 'allowed';
  state.limited = null;
  state.refused = 'wrong_password';
  state.authFails = true;
  state.calls = [];
  oneAnswer(false);
});

describe('Landing 72 · the door gives one answer when switched on (R6)', () => {
  it('as drawn, the door says why: not on the team list, switched off', async () => {
    state.check = 'not_listed';
    expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'not_listed' });
    state.check = 'switched_off';
    expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'switched_off' });
    expect(state.calls, 'no password is checked for a refused e-mail').not.toContain('auth.signInWithPassword');
  });

  it('with one answer on, an e-mail not listed or switched off hears what a wrong password hears', async () => {
    oneAnswer(true);
    for (const why of ['not_listed', 'switched_off']) {
      state.check = why;
      expect(await signInWithPassword(MAIL, PASSWORD, null), why).toEqual({ ok: false, error: 'wrong_password' });
    }
    expect(state.calls, 'still no password is checked for it').not.toContain('auth.signInWithPassword');
    // the same words as a listed e-mail with a wrong password
    state.check = 'allowed';
    expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'wrong_password' });
  });

  it('and "too many attempts" once it is locked, as a listed e-mail does', async () => {
    oneAnswer(true);
    state.check = 'not_listed';
    state.limited = 'locked';
    expect(await signInWithPassword(MAIL, PASSWORD, null), 'the try that locked it').toEqual({
      ok: false,
      error: 'rate_limited',
    });
    state.check = 'locked';
    expect(await signInWithPassword(MAIL, PASSWORD, null), 'and every try after it').toEqual({
      ok: false,
      error: 'rate_limited',
    });
    // a listed e-mail: the wrong password that locks it says the same
    state.check = 'allowed';
    state.refused = 'locked';
    expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'rate_limited' });
  });

  it('a wrong password, a locked e-mail and a server not reached read as they did, whatever the switch', async () => {
    for (const on of [false, true]) {
      oneAnswer(on);
      state.check = 'allowed';
      state.refused = 'wrong_password';
      expect(await signInWithPassword(MAIL, PASSWORD, null), `wrong password, one answer ${on}`).toEqual({
        ok: false,
        error: 'wrong_password',
      });
      state.check = 'rate_limited';
      expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'rate_limited' });
      state.check = 'something else';
      expect(await signInWithPassword(MAIL, PASSWORD, null)).toEqual({ ok: false, error: 'unavailable' });
      expect(await signInWithPassword('not an e-mail', PASSWORD, null)).toEqual({ ok: false, error: 'invalid_email' });
    }
  });

  it('the emailed-code door, with one answer on, says "sent" to every e-mail and sends nothing to one it refused', async () => {
    state.check = 'not_listed';
    expect(await sendCode(MAIL), 'as drawn, it says why').toEqual({ ok: false, error: 'not_listed' });
    oneAnswer(true);
    for (const why of ['not_listed', 'switched_off']) {
      state.check = why;
      expect(await sendCode(MAIL), why).toEqual({ ok: true, email: MAIL });
    }
    expect(state.calls, 'nothing is sent to an e-mail the door refused').not.toContain('auth.signInWithOtp');
    state.check = 'allowed';
    expect(await sendCode(MAIL)).toEqual({ ok: true, email: MAIL });
    expect(state.calls, 'an allowed e-mail is sent its code').toContain('auth.signInWithOtp');
  });

  it('the server reads the switch with the app-wide settings; a database not reached leaves the door as drawn', async () => {
    oneAnswer(true);
    expect((await getAppSettings()).sign_in_one_answer).toBe(true);
    oneAnswer(false);
    expect((await getAppSettings()).sign_in_one_answer).toBe(false);
    state.settings = { data: { ...SAID }, error: null };
    expect((await getAppSettings()).sign_in_one_answer, 'an older database: no such key').toBe(false);
    state.settings = { data: { ...SAID, 'auth.sign_in_one_answer': 'yes' }, error: null };
    expect((await getAppSettings()).sign_in_one_answer, 'only a plain true switches it on').toBe(false);
    state.settings = { data: null, error: { message: 'made up: not reached' } };
    state.check = 'not_listed';
    expect(await signInWithPassword(MAIL, PASSWORD, null), 'not reached: as drawn').toEqual({
      ok: false,
      error: 'not_listed',
    });
  });
});
