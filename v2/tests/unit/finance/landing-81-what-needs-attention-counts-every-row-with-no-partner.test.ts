/**
 * Landing 81 (V721) — "Counted rows with no partner" is every such row the Checks tab lists as counted: matched to no
 * partner, an unknown client ID, or two partners at once. The last kind was left out. Every value is made up.
 * Sabotages: tests/sabotage/landing-81.mjs, tests/sabotage/finance-walk-448.mjs.
 */
import { describe, expect, it } from 'vitest';
import { attention } from '@/modules/finance/figures';

describe('what needs attention', () => {
  it('counts a row that matches two partners among the rows with no partner', () => {
    const health = [
      { key: 'no_organisation', count: 4 },
      { key: 'unknown_client_id', count: 2 },
      { key: 'match_conflict', count: 1 },
      { key: 'checks_failed', count: 9 },
    ] as Parameters<typeof attention>[0];
    expect(attention(health, 0)).toMatchObject({ noClient: 7, checks: 9 });
  });
  it('counts a number that counts more than once among the checks that fail (V856)', () => {
    const health = [
      { key: 'checks_failed', count: 2 },
      { key: 'counted_twice', count: 1 },
    ] as Parameters<typeof attention>[0];
    expect(attention(health, 0).checks).toBe(3);
    expect(attention(health.slice(1), 0).checks).toBe(1);
  });
});
