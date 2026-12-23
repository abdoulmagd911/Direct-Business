import type { Notification } from './useNotifications';

/** The Riyadh day of a moment, as 2026-12-23 (V40). */
export const riyadhDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });

/** One item of the bell's list: a notice, or every comment notice of one record on one day. */
export type Shown = {
  key: string;
  ids: string[];
  unreadIds: string[];
  newest: Notification;
  count: number;
  preview: string | null;
  unread: boolean;
};

const previewOf = (n: Notification) =>
  typeof n.label_args?.preview === 'string' ? (n.label_args.preview as string) : null;

/**
 * The bell's items from the notices read: comment notices collapse to one item per record per day — the newest one's
 * line, a count and the latest comment's preview, unread when any of them is; mark-read and snooze take them all
 * together. The list draws these and every unread number counts these (V720), so a number is the items a person sees.
 */
export function shownItems(rows: readonly Notification[]): Shown[] {
  const out: Shown[] = [];
  const byKey = new Map<string, Shown>();
  for (const n of rows) {
    const grouped = n.kind === 'commented' && n.entity && n.entity_id;
    const key = grouped ? `commented:${n.entity}:${n.entity_id}:${riyadhDay(new Date(n.created_at))}` : n.id;
    const g = grouped ? byKey.get(key) : undefined;
    if (!g) {
      const s: Shown = {
        key,
        ids: [n.id],
        unreadIds: n.read_at ? [] : [n.id],
        newest: n,
        count: 1,
        preview: grouped ? previewOf(n) : null,
        unread: !n.read_at,
      };
      if (grouped) byKey.set(key, s);
      out.push(s);
      continue;
    }
    g.ids.push(n.id);
    if (!n.read_at) {
      g.unreadIds.push(n.id);
      g.unread = true;
    }
    g.count += 1;
    if (n.created_at > g.newest.created_at) {
      g.newest = n;
      g.preview = previewOf(n);
    }
  }
  return out;
}

/**
 * One tab's unread numbers, from the notices read and the database's own count of every unread notice: `older` are
 * the unread ones past the newest hundred the list holds (said under the list), `total` the tab's number and, for
 * All, the badge — the unread items listed plus those older ones.
 */
export function unreadOf(rows: readonly Notification[], everyUnread: number): { total: number; older: number } {
  const older = Math.max(0, everyUnread - rows.filter((n) => !n.read_at).length);
  return { total: shownItems(rows).filter((s) => s.unread).length + older, older };
}
