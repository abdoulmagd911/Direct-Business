/**
 * Landing 69 — what the Activity page asks the database for (the review of 2 Dec):
 *   F-19  "Since 2 Dec" is asked from the first moment of 2 Dec in Riyadh — it was the day's noon, which hid the
 *         morning of the day asked for;
 *   F-18  the search in the address is asked of both reads — the rows and their total — so "Show all" counts what
 *         was searched for; one typed letter is no search; the page hands the screen the words the address holds.
 * Every value is made up.
 * Sabotage: tests/sabotage/landing-69.mjs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../../../src/core/auth/me';

type Call = { fn: string; args: Record<string, unknown> };
const calls = vi.hoisted(() => [] as Call[]);
let log: unknown[] = [];

const head = {
  status: 'ok',
  person: { id: 'made-up-person', role: { key: 'head', is_admin: false } },
  levels: { activity: 'view' },
  capabilities: [],
  departments: [],
  profile: null,
  test_switch: null,
} as unknown as Me;

vi.mock('server-only', () => ({}));
vi.mock('@/core/db/server-rpc', () => ({
  serverRpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fn === 'org') return { departments: [], teams: [], roles: [], people: [] };
    if (fn === 'activity') return log;
    return [];
  }),
}));
vi.mock('@/core/auth/require-me', () => ({ requireMe: vi.fn(async () => head) }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (k: string) => k }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/activity',
}));

const { default: ActivityPage } = await import('@/app/(app)/activity/page');

/** The page for an address; answers the props it hands the screen. */
const page = async (q: Record<string, string>) => {
  const el = (await ActivityPage({ searchParams: Promise.resolve(q) })) as {
    props: {
      children: {
        props: { filters: Record<string, string>; sinceIso?: string; rows: unknown[]; earlier?: boolean };
      };
    };
  };
  return el.props.children.props;
};
const asked = (fn: string) => calls.find((c) => c.fn === fn)!.args;

beforeEach(() => {
  calls.length = 0;
  log = [];
});

describe('F-19 — Since is asked from the first moment of that day in Riyadh', () => {
  it('the rows are asked from 00:00 Riyadh of the day', async () => {
    const props = await page({ since: '2026-12-02' });
    expect(asked('activity').p_since).toBe('2026-12-01T21:00:00.000Z');
    expect(props.sinceIso, 'and "Show earlier" is handed the same instant').toBe('2026-12-01T21:00:00.000Z');
  });
  it('half-typed text asks for no day at all, and the box keeps its text', async () => {
    const props = await page({ since: '2026-1' });
    expect(asked('activity').p_since).toBeUndefined();
    expect(props.filters.since).toBe('2026-1');
  });
});

describe('F-18 — the search in the address is asked of the database', () => {
  it('the read takes the typed words, with the other filters', async () => {
    const props = await page({ q: '  Made   up Org ', actor: 'made-up-actor' });
    expect(asked('activity').p_q).toBe('Made up Org');
    expect(asked('activity').p_actor).toBe('made-up-actor');
    expect(props.filters.q, 'the screen is handed the words the address holds').toBe('Made up Org');
  });
  it('no search in the address asks for none', async () => {
    await page({});
    expect(asked('activity').p_q).toBeUndefined();
  });
  it('one typed letter is no search', async () => {
    await page({ q: 'q' });
    expect(asked('activity').p_q).toBeUndefined();
  });
});

describe('V790 — the page asks for one change more than it shows, and never for the log to be counted', () => {
  const made = (n: number) => Array.from({ length: n }, (_, i) => ({ request_id: `r${i}` }));
  it('a longer log shows five hundred and says that older ones wait', async () => {
    log = made(501);
    const props = await page({});
    expect(asked('activity').p_limit, 'one more than a page').toBe(501);
    expect(props.rows).toHaveLength(500);
    expect(props.earlier, 'older ones wait').toBe(true);
    expect(calls.map((c) => c.fn)).not.toContain('activity_total');
  });
  it('a log of exactly one page has nothing older', async () => {
    log = made(500);
    const props = await page({});
    expect(props.rows).toHaveLength(500);
    expect(props.earlier).toBe(false);
  });
});
