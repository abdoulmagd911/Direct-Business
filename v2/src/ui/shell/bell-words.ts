import { riyadhDay } from '@/core/notify/shown';
import type { Notification } from '@/core/notify/useNotifications';

export { riyadhDay };

export type Group = 'today' | 'yesterday' | 'earlier';

const DAY_MS = 86_400_000;

/** Today, yesterday and tomorrow are Riyadh days counted from the SERVER's clock (V40, QA-74): the browser's clock and zone decide nothing. */
export const groupOf = (at: string, now: Date): Group => {
  const day = riyadhDay(new Date(at));
  const today = riyadhDay(now);
  const yesterday = riyadhDay(new Date(now.getTime() - DAY_MS));
  return day === today ? 'today' : day === yesterday ? 'yesterday' : 'earlier';
};

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * The record's NAME for the line, never its type (26 Oct): what the server named for a reader who may see it (QA-553),
 * else the name the notice itself carries in its label arguments (a task's title, a client's name), else — only when
 * there is no name at all — the kind's word. An Undo carries the code of what it took back as `label`: never a name
 * (V858).
 */
export function recordName(n: Notification, locale: 'en' | 'ar', kindWord: string): string {
  const own = (locale === 'ar' ? n.title_ar : n.title) ?? n.title;
  if (text(own)) return text(own)!;
  const a = (n.label_args ?? {}) as Record<string, unknown>;
  const named = text(a.title) ?? text(a.name) ?? text(a.record);
  return named ?? kindWord;
}

/**
 * A due-date notice says where its day stands NOW, not where it stood when it was made: past its day it is overdue,
 * on its day it is due today, before it, coming due (26 Oct). Null for any other notice.
 */
export function dueState(n: Notification, now: Date): 'overdue' | 'today' | 'coming' | null {
  if (n.kind !== 'alert_due_tomorrow') return null;
  const due = text(((n.label_args ?? {}) as Record<string, unknown>).due_on);
  if (!due) return 'coming';
  const today = riyadhDay(now);
  return due < today ? 'overdue' : due === today ? 'today' : 'coming';
}

/**
 * What a question's notice adds to its line (V761): the kind asked for in the language on screen and the day the answer
 * is wanted by, or the Yes or No of an answer. Null for any other notice, and for a plain question.
 */
export function askWords(
  n: Notification,
  locale: 'en' | 'ar',
): { kind: string | null; by: string | null; yes: boolean | null } | null {
  if (n.kind !== 'asked' && n.kind !== 'question_answered') return null;
  const a = (n.label_args ?? {}) as Record<string, unknown>;
  const kind = (locale === 'ar' ? text(a.kind_ar) : null) ?? text(a.kind_en);
  const by = text(a.answer_by);
  const yes = typeof a.yes === 'boolean' ? a.yes : null;
  return kind || by || yes !== null ? { kind, by, yes } : null;
}
