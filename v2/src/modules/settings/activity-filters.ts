/**
 * The Activity page's own filters, said once (Landing 69): what the Since box and the search box mean to the read.
 */

/** A whole day as the Since box holds it. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The instant a "Since" day begins, in Riyadh (the company's calendar; no summer time). F-19: the page used the
 * day's NOON, so "Since 2 Dec" left out everything done on 2 Dec before twelve — the day the person asked for. A day
 * starts at its first moment, and the read takes everything from that moment on. Anything that is not a whole day
 * (half-typed text) is no filter at all.
 */
export function sinceInstant(day: string | null | undefined): string | undefined {
  if (!day || !DAY.test(day)) return undefined;
  const at = new Date(`${day}T00:00:00+03:00`);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

/** The fewest characters that make a search (the database's rule too: audit.search_needle). */
export const SEARCH_MIN = 2;

/** The search as the address holds it: what was typed, without the spaces around it or doubled inside it. */
export function searchWords(typed: string | null | undefined): string {
  return (typed ?? '').trim().replace(/\s+/g, ' ');
}

/** The words the read is asked for; nothing when the box holds too little to be a search. */
export function searchAsked(typed: string | null | undefined): string | undefined {
  const q = searchWords(typed);
  return q.length >= SEARCH_MIN ? q : undefined;
}

/** True when one of a row's words carries every typed word, whatever the case — the Settings log's own search. */
export function saysAll(words: (string | null | undefined)[], typed: string): boolean {
  const asked = searchAsked(typed);
  if (!asked) return true;
  const hay = words
    .filter((w): w is string => typeof w === 'string')
    .join(' ')
    .toLowerCase();
  return asked
    .toLowerCase()
    .split(' ')
    .every((w) => hay.includes(w));
}

/** How many changes one page of the log shows; the read is asked for one more (V790). */
export const ACTIVITY_PAGE = 500;

/**
 * A page of the log out of what was read: its rows, and whether older ones wait. The log is not counted for that (a
 * count goes through all of it): the read brings one more than the page shows, and that one says it (V790).
 */
export function activityPage<Row>(read: Row[]): { rows: Row[]; earlier: boolean } {
  return { rows: read.slice(0, ACTIVITY_PAGE), earlier: read.length > ACTIVITY_PAGE };
}
