// The achievements mode of the Past work grid (builder C's PastWorkGrid, #105) — what Achievements passes it: the
// categories as the grid's choices, the codes that carry a deal value (the Value column, V502, V505), and the held
// keys with their values as the grid's `HeldKey` (V502), from api.backfill_achievement_keys_held (V378). Plain data,
// no React, so it is tested without the component. The screen is PastAchievements (Landing 95, V780).
import { DbError } from '@/core/db/errors';
import type { Category, ReportKind } from './types';

/** The grid's choice: a category by its code, with both names (V76). */
export type GridChoice = { key: string; en: string; ar: string };

/** What the database holds under a key (the grid's HeldKey): the deal value and where it came from. */
export type GridHeldKey = {
  amount: number | null;
  from: { kind: ReportKind; period: string } | 'typed' | null;
};

/** api.backfill_achievement_keys_held's answer, one row per held key. */
export type HeldKeyRow = {
  key: string;
  amount: number | null;
  from_kind: ReportKind | null;
  from_period: string | null;
  typed: boolean;
};

/**
 * The categories a paste may name: the active ones, sub-categories under their parents, by code. A KPI whose result is
 * typed each month takes no achievements (V571), so it is not offered: one such row would refuse the whole paste.
 */
export function choicesOf(categories: readonly Category[]): GridChoice[] {
  return categories
    .filter((c) => c.active && c.kpi_source !== 'typed')
    .map((c) => ({ key: c.code, en: c.name_en, ar: c.name_ar }));
}

/** The codes whose rows carry a deal value (Contract signed, MoU and their sub-categories). */
export function valueKindsOf(categories: readonly Category[]): string[] {
  return categories.filter((c) => c.active && c.has_deal_value).map((c) => c.code);
}

/** The held keys as the grid reads them: a report it came from, `typed` by a person, or blank (null). */
export function heldKeysOf(rows: readonly HeldKeyRow[]): Map<string, GridHeldKey> {
  return new Map(
    rows.map((r) => [
      r.key,
      {
        amount: r.amount === null ? null : Number(r.amount),
        from: r.typed ? 'typed' : r.from_kind && r.from_period ? { kind: r.from_kind, period: r.from_period } : null,
      },
    ]),
  );
}

/**
 * A refused save of a paste, read from the database's answer: which row it names (its place in the request, from 0)
 * and what is left of the detail for the words — `3:2023` is row 3 and the year 2023. A refusal that names no row
 * leaves it null.
 */
export function rowRefused(e: unknown): { key: string; row: number | null; detail: string } | null {
  if (!(e instanceof DbError)) return null;
  const detail = e.detail ?? '';
  const plain = /^(\d+)(?::(.*))?$/.exec(detail);
  if (plain) return { key: e.key, row: Number(plain[1]), detail: plain[2] ?? '' };
  try {
    const row = (JSON.parse(detail) as { row?: unknown } | null)?.row;
    return { key: e.key, row: typeof row === 'number' ? row : null, detail: '' };
  } catch {
    return { key: e.key, row: null, detail: '' };
  }
}

/** A saved row that may repeat an earlier achievement (V531): the paste never asks, it names them after the save. */
export type MayRepeat = { id: string; title: string; earlier: { id: string; number: string } };

/** The repeats api.backfill_achievements names, each with its row's title and the closest earlier achievement. */
export function mayRepeatOf(
  answer: { repeats?: { row: number; id: string; matches: { id: string; number: string }[] }[] } | null,
  rows: readonly { title: string }[],
): MayRepeat[] {
  return (answer?.repeats ?? []).flatMap((r) => {
    const earlier = r.matches[0];
    const title = rows[r.row]?.title;
    return earlier && title ? [{ id: r.id, title, earlier: { id: earlier.id, number: earlier.number } }] : [];
  });
}
