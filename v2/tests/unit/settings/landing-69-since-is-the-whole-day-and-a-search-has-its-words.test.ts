/**
 * Landing 69 — the Activity page's filters, as rules (the review of 2 Dec):
 *   F-19  "Since 2 Dec" shows 2 Dec. The page asked from the day's noon in Riyadh, so everything done that morning
 *         was left out; the day begins at its first moment.
 *   F-18  the search: what the address keeps, what is asked of the database (two characters or more — the database's
 *         own rule), and the Settings log's own search over the words a row shows.
 * Every value is made up.
 * Sabotage: tests/sabotage/landing-69.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  SEARCH_MIN,
  saysAll,
  searchAsked,
  searchWords,
  sinceInstant,
} from '../../../src/modules/settings/activity-filters';

describe('F-19 — Since is from the first moment of that day in Riyadh', () => {
  it('2 Dec begins at 00:00 in Riyadh, which is 21:00 the evening before in UTC', () => {
    expect(sinceInstant('2026-12-02')).toBe('2026-12-01T21:00:00.000Z');
  });
  it('so a change made on 2 Dec at 08:30 in Riyadh is inside "Since 2 Dec"', () => {
    const made = new Date('2026-12-02T08:30:00+03:00').toISOString();
    expect(made >= sinceInstant('2026-12-02')!, 'the morning of the day asked for is shown').toBe(true);
  });
  it('and one made on 1 Dec at 23:59 in Riyadh is not', () => {
    const made = new Date('2026-12-01T23:59:00+03:00').toISOString();
    expect(made >= sinceInstant('2026-12-02')!).toBe(false);
  });
  it('the first minute after midnight in Riyadh counts for the new day, though it is still the day before in UTC', () => {
    const made = new Date('2026-12-02T00:01:00+03:00').toISOString();
    expect(made.slice(0, 10), 'the UTC day is still 1 Dec').toBe('2026-12-01');
    expect(made >= sinceInstant('2026-12-02')!).toBe(true);
  });
  it('half-typed text, nothing, or a day that is no day is no filter — never an error', () => {
    expect(sinceInstant('2026-1')).toBeUndefined();
    expect(sinceInstant('')).toBeUndefined();
    expect(sinceInstant(null)).toBeUndefined();
    expect(sinceInstant('2026-13-45')).toBeUndefined();
  });
});

describe('F-18 — the search’s words', () => {
  it('the address keeps what was typed, without the spaces around it or doubled inside it', () => {
    expect(searchWords('  Made   up  Org ')).toBe('Made up Org');
    expect(searchWords(undefined)).toBe('');
  });
  it('fewer than two characters is no search at all', () => {
    expect(SEARCH_MIN).toBe(2);
    expect(searchAsked('q')).toBeUndefined();
    expect(searchAsked('   ')).toBeUndefined();
    expect(searchAsked(' qu ')).toBe('qu');
  });
  it('a row says the search when its words carry every typed word, whatever the case', () => {
    const row = ['Default theme', 'Light → Dark', 'TEST Person A', 'made up: asked by the team'];
    expect(saysAll(row, 'theme')).toBe(true);
    expect(saysAll(row, 'PERSON dark')).toBe(true);
    expect(saysAll(row, 'theme nothing')).toBe(false);
    expect(saysAll(row, 'x'), 'too short to be a search: every row stays').toBe(true);
    expect(saysAll([null, undefined, 'فريق الاختبار'], 'الاختبار'), 'Arabic words too').toBe(true);
  });
});
