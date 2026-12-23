// @vitest-environment jsdom
/**
 * Landing 72 — every cookie carries its flags (R8), the browser's part: the session the browser refreshes itself and
 * the look-and-language cookies (theme, density, language) are written Secure on an https address, SameSite=Lax —
 * and without Secure on a builder's plain http address. Every value is made up.
 * Sabotages: tests/sabotage/landing-72.mjs.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { made } = vi.hoisted(() => ({ made: [] as { cookieOptions?: unknown }[] }));
vi.mock('@supabase/ssr', () => ({
  createBrowserClient: (_url: string, _key: string, options: { cookieOptions?: unknown }) => {
    made.push(options);
    return {};
  },
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://madeupproject.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'made-up-publishable';

const at = (url: string) =>
  (globalThis as unknown as { jsdom: { reconfigure(o: { url: string }): void } }).jsdom.reconfigure({ url });
/** Every cookie the page writes while `run` runs, as written (flags and all). */
function written(run: () => void): string[] {
  const lines: string[] = [];
  const own = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => own.get!.call(document),
    set: (v: string) => {
      lines.push(v);
      own.set!.call(document, v);
    },
  });
  try {
    run();
  } finally {
    delete (document as { cookie?: string }).cookie;
  }
  return lines;
}

afterEach(() => {
  made.length = 0;
  vi.resetModules();
});

describe('Landing 72 · the browser writes its cookies with the same flags (R8)', () => {
  it('on https: the session the browser refreshes is Secure, SameSite=Lax; so are the look-and-language cookies', async () => {
    at('https://workspace.example.test/my-day');
    expect(window.location.protocol).toBe('https:');
    const { browserDb } = await import('../../../src/core/db/client');
    browserDb();
    expect(made[0]!.cookieOptions).toEqual({ path: '/', sameSite: 'lax', secure: true });
    const { setPref } = await import('../../../src/core/prefs');
    const lines = written(() => setPref('theme', 'dark'));
    expect(lines.length, 'the choice and its mark').toBe(2);
    for (const line of lines) {
      expect(line, line.split('=')[0]).toMatch(/; path=\/; samesite=lax; secure$/);
      expect(line).toMatch(/; max-age=\d+; /);
    }
    expect(document.cookie, 'and the browser kept the choice').toContain('v2.theme=dark');
  });

  it("on a builder's plain http address nothing is Secure", async () => {
    at('http://127.0.0.1:9300/my-day');
    const { browserDb } = await import('../../../src/core/db/client');
    browserDb();
    expect(made[0]!.cookieOptions).toEqual({ path: '/', sameSite: 'lax', secure: false });
    const { setPref } = await import('../../../src/core/prefs');
    for (const line of written(() => setPref('density', 'compact'))) {
      expect(line).toMatch(/; path=\/; samesite=lax$/);
      expect(line).not.toContain('secure');
    }
    expect(document.cookie).toContain('v2.density=compact');
  });
});
