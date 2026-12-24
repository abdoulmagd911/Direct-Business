import type { CodeRow, CodeState } from './types';

/**
 * A code's state from its dates, against today: expired once its last day has passed, inactive before its first
 * day, active in between (open ends count as live). This mirrors finance.code_state in the database — the two
 * must stay the same rule; the list the screen shows carries the database's own state, and this is only the
 * filter's and the tests' copy of the rule.
 */
export function codeState(validFrom: string | null, validTo: string | null, today: string): CodeState {
  if (validTo !== null && validTo < today) return 'expired';
  if (validFrom !== null && validFrom > today) return 'inactive';
  return 'active';
}

/** What the list can be ordered by (V801); total discount first is the order it opens in. */
export const CODE_SORTS = ['discount', 'collected', 'code', 'partner'] as const;
export type CodeSort = (typeof CODE_SORTS)[number];

/** The list in order: a figure highest first with none at the end, a name A to Z; codes alike stand by their text. */
export function sortCodes(
  rows: CodeRow[],
  by: CodeSort = 'discount',
  partner: (r: CodeRow) => string = (r) => r.partner_name ?? '',
): CodeRow[] {
  const text = (a: string, b: string) => (a && b ? a.localeCompare(b) : Number(!a) - Number(!b));
  const figure = (a: number | null, b: number | null) =>
    a === null || b === null ? Number(a === null) - Number(b === null) : b - a;
  return [...rows].sort(
    (a, b) =>
      (by === 'discount'
        ? figure(a.total_discount, b.total_discount)
        : by === 'collected'
          ? figure(a.total_collected, b.total_collected)
          : by === 'partner'
            ? text(partner(a), partner(b))
            : 0) || a.code.localeCompare(b.code),
  );
}

/** A saved view of the list as it stands today: a state or an order it no longer knows is the list's own. */
export function codesView(q: Record<string, unknown>): { state: CodeState | 'all'; q: string; sort: CodeSort } {
  return {
    state: (['active', 'inactive', 'expired'] as const).find((s) => s === q.state) ?? 'all',
    q: typeof q.q === 'string' ? q.q : '',
    sort: CODE_SORTS.find((s) => s === q.sort) ?? 'discount',
  };
}

/** The state filter: 'all' keeps the list as sorted; otherwise only the codes in that state. */
export function filterCodes(rows: CodeRow[], state: CodeState | 'all'): CodeRow[] {
  if (state === 'all') return rows;
  return rows.filter((r) => r.state === state);
}

/**
 * The search box (F-B3-04, Landing 15): a code whose text carries the typed fragment, case-insensitively, in
 * the list's own order. An empty box keeps the list as it is.
 */
export function searchCodes(rows: CodeRow[], query: string): CodeRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => r.code.toLowerCase().includes(q));
}
