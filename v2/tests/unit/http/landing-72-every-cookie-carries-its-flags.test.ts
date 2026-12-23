/**
 * Landing 72 — sign-in hardening (the November review, R8: "no cookie flags set"). The session cookie was written
 * with the Supabase library's own defaults: SameSite=Lax and no Secure. Now every cookie the app writes carries its
 * flags by the app's own rule (src/core/http/cookie-flags.ts): Secure on an https address, SameSite=Lax, the whole
 * app's path — on the server (a sign-in, a sign-out), in the proxy (a refreshed session, the "still in use" mark)
 * and in the browser (the browser's own refresh: the jsdom test beside this one). HttpOnly stays off the session
 * cookie on purpose: the screens read the database from the browser as the signed-in person.
 * Every value is made up. Sabotages: tests/sabotage/landing-72.mjs.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieAttributes, isHttps, sessionCookieOptions } from '../../../src/core/http/cookie-flags';

type Made = {
  cookieOptions?: Record<string, unknown>;
  cookies: { setAll: (list: unknown[], headers?: object) => void };
};
const { made, forwarded } = vi.hoisted(() => ({ made: [] as Made[], forwarded: { proto: null as string | null } }));
vi.mock('server-only', () => ({}));
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), cache: (fn: unknown) => fn }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
  headers: async () => ({ get: (name: string) => (name === 'x-forwarded-proto' ? forwarded.proto : null) }),
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (_url: string, _key: string, options: Made) => {
    made.push(options);
    return {
      auth: {
        // as the library does when a session is refreshed: the cookie is written with the client's cookie options
        getClaims: async () => {
          options.cookies.setAll(
            [{ name: 'sb-madeup-auth-token', value: 'made-up-refreshed', options: { ...options.cookieOptions } }],
            {},
          );
          return { data: { claims: { sub: 'made-up' } } };
        },
      },
      rpc: async () => ({ data: 'ok' }),
    };
  },
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://madeupproject.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'made-up-publishable';
const { updateSession } = await import('../../../src/core/db/proxy-session');
const { serverDb } = await import('../../../src/core/db/server');

const setCookies = (res: { headers: Headers }) => res.headers.getSetCookie();
const flagsOf = (line: string) =>
  line
    .split(';')
    .slice(1)
    .map((p) => p.trim().toLowerCase());

beforeEach(() => {
  made.length = 0;
  forwarded.proto = null;
});

describe('Landing 72 · every cookie carries its flags (R8)', () => {
  it('the rule: Secure on https only, SameSite=Lax, the whole app', () => {
    expect(sessionCookieOptions(true)).toEqual({ path: '/', sameSite: 'lax', secure: true });
    expect(sessionCookieOptions(false)).toEqual({ path: '/', sameSite: 'lax', secure: false });
    expect(cookieAttributes(true)).toBe('path=/; samesite=lax; secure');
    expect(cookieAttributes(false)).toBe('path=/; samesite=lax');
    for (const yes of ['https', 'https:', 'https,http', ' https ']) expect(isHttps(yes), yes).toBe(true);
    for (const no of ['http', 'http:', 'http,https', '', null, undefined, 'httpsx'])
      expect(isHttps(no), `${no}`).toBe(false);
  });

  it('the proxy writes a refreshed session and its "still in use" mark Secure on https, SameSite=Lax', async () => {
    const res = await updateSession(
      new NextRequest('https://workspace.example.test/tasks', { headers: { cookie: 'sb-madeup-auth-token=made-up' } }),
    );
    expect(made[0]!.cookieOptions, 'the session cookie options').toEqual({ path: '/', sameSite: 'lax', secure: true });
    const lines = setCookies(res);
    const session = lines.find((l) => l.startsWith('sb-madeup-auth-token='))!;
    expect(flagsOf(session), 'the refreshed session').toEqual(
      expect.arrayContaining(['secure', 'samesite=lax', 'path=/']),
    );
    expect(flagsOf(session), 'the browser reads its own session: never HttpOnly').not.toContain('httponly');
    const seen = lines.find((l) => l.startsWith('v2_seen='))!;
    expect(flagsOf(seen), 'the mark only the server reads').toEqual(
      expect.arrayContaining(['secure', 'samesite=lax', 'path=/', 'httponly']),
    );
  });

  it("on a builder's plain http address nothing is Secure, so the browser keeps the session", async () => {
    const res = await updateSession(
      new NextRequest('http://127.0.0.1:9300/tasks', { headers: { cookie: 'sb-madeup-auth-token=made-up' } }),
    );
    expect(made[0]!.cookieOptions).toEqual({ path: '/', sameSite: 'lax', secure: false });
    for (const line of setCookies(res)) {
      expect(flagsOf(line), line.split('=')[0]).not.toContain('secure');
      expect(flagsOf(line), line.split('=')[0]).toContain('samesite=lax');
    }
  });

  it('the server writes a sign-in the same way: Secure when the visitor came over https', async () => {
    forwarded.proto = 'https';
    await serverDb();
    expect(made[0]!.cookieOptions, 'https at the front door').toEqual({ path: '/', sameSite: 'lax', secure: true });
    made.length = 0;
    forwarded.proto = null;
    await serverDb();
    expect(made[0]!.cookieOptions, 'no front door: a plain address').toEqual({
      path: '/',
      sameSite: 'lax',
      secure: false,
    });
  });
});
