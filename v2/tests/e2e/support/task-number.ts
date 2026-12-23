let last = 0;

/**
 * A made-up task number that is always later than the one before it, as real ones are. Today's three orders a day's
 * tasks by number, and two tasks made in one millisecond used to take the order of their random endings — so a spec that
 * reads the order went red now and then (v2/main's run of 23 Dec). The ending only keeps two workers apart.
 */
export function risingTaskNumber(prefix: string): string {
  last = Math.max(last + 1, Date.now());
  return `${prefix}-${last}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
}
