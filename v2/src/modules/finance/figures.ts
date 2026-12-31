import type { ClosedMonth, HealthEntry, LateChange, MonthFigure, PaymentsAsOf, Period } from './types';
import { START_RULES } from '@/core/settings/rules';
import { monthsBetween } from './period';

/**
 * A big figure in its short form (5.73M, 918K, 1.5K), or null when it has none (under a thousand). A tile that shows a short
 * form prints its exact figure under it, so the short form hides no riyal (OLD-041, OA5).
 */
export function shortForm(n: number): string | null {
  const a = Math.abs(n);
  // the unit is chosen after rounding, so 999,500 reads 1.00M and never 1000K
  const thousands = Math.round(a / 1_000);
  if (a >= 1_000_000 || thousands >= 1_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (a >= 10_000) return `${Math.round(n / 1_000)}K`;
  if (a >= 1_000) return `${(Math.round(n / 100) / 10).toString()}K`;
  return null;
}

/** What the Overview draws for one month of the period. */
export type MonthRow = {
  month: string;
  /** Null when the month has no unit at all: drawn as a dash, never as 0. */
  figures: MonthFigure | null;
  state: 'open' | 'ended' | 'closed';
  closed: ClosedMonth | null;
  late: LateChange[];
};

/**
 * The months table: every month the period covers, newest first so this month is the first row (the 30-second rule),
 * each with its close and its late changes. A month is Open while it is the running one, Closed once a close exists,
 * and otherwise ended and waiting for its close (V620).
 */
export function monthRows(period: Period, closed: ClosedMonth[], thisMonth: string): MonthRow[] {
  const byMonth = new Map(period.months.map((m) => [m.month_on, m]));
  const closes = new Map(closed.map((c) => [c.month, c]));
  return monthsBetween(period.from, period.to)
    .filter((m) => m <= thisMonth)
    .map((month): MonthRow => {
      const close = closes.get(month) ?? null;
      return {
        month,
        figures: byMonth.get(month) ?? null,
        state: close ? 'closed' : month < thisMonth ? 'ended' : 'open',
        closed: close,
        late: close?.late_changes ?? [],
      };
    })
    .reverse();
}

/**
 * What a late-change line adds to the month's profit, in its two parts: the main amount (a payment or cancellation by
 * its revenue, a late cost by minus its cost) and, when the same unit changed on the other side too, that part as
 * well — so a unit whose revenue and cost both moved shows both (QA-544).
 */
export function lateParts(c: LateChange): { main: number; other: { of: 'cost' | 'revenue'; amount: number } | null } {
  const revenue = c.revenue_change ?? 0;
  const cost = -(c.cost_change ?? 0);
  if (c.change === 'cost_changed')
    return { main: cost, other: revenue !== 0 ? { of: 'revenue', amount: revenue } : null };
  return { main: revenue, other: cost !== 0 ? { of: 'cost', amount: cost } : null };
}

/** The late lines of the closed months a period covers; null when the closed months could not be read (QA-543). */
export function lateCount(closed: ClosedMonth[] | null, from: string, to: string): number | null {
  if (!closed) return null;
  const first = `${from.slice(0, 7)}-01`;
  return closed.filter((c) => c.month >= first && c.month <= to).reduce((sum, c) => sum + c.late_changes.length, 0);
}

/**
 * The three counts of the Needs attention strip. Checks failing and No client come from the health read alone; Late
 * changes needs the closed months and is null (unknown) when they could not be read.
 */
export function attention(health: HealthEntry[], late: number | null) {
  const n = (key: string) => health.find((h) => h.key === key)?.count ?? 0;
  return {
    // an invoice whose own lines disagree, and a number that counts more than once: Checks names both (V856)
    checks: n('checks_failed') + n('counted_twice'),
    // every counted row with no partner: matched to none, an unknown client ID, or two partners at once (V721)
    noClient: n('no_organisation') + n('unknown_client_id') + n('match_conflict'),
    late,
  };
}

/** The health read's answer as the strip reads it: a list, or nothing — an answer of any other shape is not figures. */
export const healthOf = (answer: unknown): HealthEntry[] | null =>
  Array.isArray(answer) ? (answer as HealthEntry[]) : null;

/**
 * What the Needs attention strip is, from its own read alone — it never waits for another block (the Late changes
 * count comes from the closed months and is a dash while they are away). It ALWAYS settles (Landing 34, the
 * follow-up): `drawn` once the read answered a list; `hidden` when the database refused the reader (a refusal is an
 * answer — the reader simply has no strip: no "Loading", no error, and no Try again that could only be refused
 * again); `failed`, in words with Try again, when the read could not be made, timed out, or answered nothing;
 * `loading` only while the read is truly on its way.
 */
export type AttentionState = 'drawn' | 'loading' | 'hidden' | 'failed';
export function attentionState(read: {
  health: HealthEntry[] | null;
  loading?: boolean;
  refused?: boolean;
}): AttentionState {
  if (read.health) return 'drawn';
  if (read.loading) return 'loading';
  return read.refused ? 'hidden' : 'failed';
}

/** The whole riyals the months do not add up to the period's tile (OA5): a gap of 1 SAR or more is named. */
export function monthsGap(period: Period): number {
  const sum = period.months.reduce((s, m) => s + m.revenue, 0);
  return Math.round((period.revenue - sum) * 100) / 100;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The Payments stamp as the page says it (Landing 34). `as_of` is the day the figures were last read from Payments —
 * the OLDEST of the files' days, so the page never claims to be fresher than the oldest file behind it. It is stale
 * once it is more than `staleDays` days before today (Riyadh; Settings › Finance, two to start with). When another file was read on a later day, that day is the
 * `newest` — said beside the stamp, so the page shows the latest date it really has; null when there is none later.
 */
export function stampOf(
  asOf: PaymentsAsOf,
  today: string,
  staleDays: number = START_RULES.stale_days,
): { day: string | null; stale: boolean; newest: string | null } {
  const day = asOf.as_of && DAY.test(asOf.as_of) ? asOf.as_of : null;
  if (!day) return { day: null, stale: false, newest: null };
  const age = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  const days = Object.values(asOf.files ?? {}).filter((d): d is string => typeof d === 'string' && DAY.test(d));
  const last = days.reduce((a, b) => (b > a ? b : a), day);
  return { day, stale: Number.isFinite(age) && age > staleDays, newest: last > day ? last : null };
}
