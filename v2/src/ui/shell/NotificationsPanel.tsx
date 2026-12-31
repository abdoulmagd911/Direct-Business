'use client';
import * as RD from '@radix-ui/react-dialog';
import { Check, Clock, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { errorKey } from '@/core/db/words';
import { formatDate } from '@/core/i18n/format';
import { useRules, useWeekend } from '@/core/settings/app-flags';
import { shownItems } from '@/core/notify/shown';
import { NOTIFICATION_TABS, type Notification, type NotificationTab } from '@/core/notify/useNotifications';
import { snoozeForAWeek, snoozeUntilTomorrow, tomorrowDayName, weekOutDay } from '@/modules/my-day/when';
import { Button } from '../Button';
import { cn } from '../cn';
import { DataState } from '../DataState';
import { DatePicker } from '../DatePicker';
import { Dialog } from '../Dialog';
import { entityRoute } from '../entity-route';
import { Field } from '../Field';
import { IconButton } from '../IconButton';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../Menu';
import { askWords, dueState, groupOf, recordName, riyadhDay } from './bell-words';
import { navStartedTo } from './nav-pending';
import { fieldLabel, listSeparator, shownFields } from '../record/diff-words';
import { Tabs } from '../Tabs';
import { toast } from '../Toast';

const DAY_MS = 86_400_000;
const plusDays = (now: Date, n: number) => riyadhDay(new Date(now.getTime() + n * DAY_MS));

/**
 * The notification centre (§3.3, V61, artboard 8): a sheet at the inline end, 480 px (full screen on a phone), tabs
 * All · Mentions · Assigned to me, the items by Today / Yesterday / Earlier with an unread dot, each a link to its
 * record where the record has a page; Mark all read; Snooze until tomorrow 08:00, a week, or a date. Escape closes it
 * and focus returns to the bell (Radix).
 */
export function NotificationsPanel({
  open,
  onOpenChange,
  tab,
  onTabChange,
  items,
  tabUnread,
  older = 0,
  failed,
  reload,
  markRead,
  snooze,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tab: NotificationTab;
  onTabChange: (t: NotificationTab) => void;
  items: Notification[] | null;
  /** Unread per tab, counted as the list draws them (null until read): each tab says its own number. */
  tabUnread: (k: NotificationTab) => number | null;
  /** Unread notices of this tab older than the list holds: said under the list, so the numbers add up (V720). */
  older?: number;
  failed: boolean;
  reload: () => Promise<void>;
  markRead: (ids?: string[]) => Promise<void>;
  snooze: (ids: string[], until: Date) => Promise<void>;
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const weekend = useWeekend();
  const { snooze: rule } = useRules();
  const router = useRouter();
  const [picking, setPicking] = useState<string[] | null>(null);
  const [day, setDay] = useState('');
  const fail = (e: unknown) => {
    const { key, detail } = errorKey(e, (k) => t.has(k));
    toast.failed(t(key, { detail }));
  };
  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      fail(e);
    }
  };
  // One plain pattern: "<who> changed <what> on <record>". The record is its name for a reader who may see it (the
  // server sends none otherwise, QA-553), else the kind's word; what changed is the fields' words, never their values.
  // The field words are the shared diff renderer's (D36(a)): the bell and the timeline name a field the same way.
  const fieldWord = (f: string) => fieldLabel(t, f);
  const wordsOf = (n: Notification, now: Date) => {
    const actor = (locale === 'ar' ? n.actor_name_ar : n.actor_name_en) ?? n.actor_name_en ?? '';
    // A dotted kind ("task.removed", "contact.removed") reads by its first part — "Task", "Contact" — never raw.
    const kindWord =
      n.entity && t.has(`entity.${n.entity}`)
        ? t(`entity.${n.entity}`)
        : n.entity && t.has(`entity.${n.entity.split('.')[0]}`)
          ? t(`entity.${n.entity.split('.')[0]}`)
          : (n.entity ?? '');
    // the record's name: the server's, else the one the notice's label carries (a note's line, a task's title), else the kind's word
    const record = recordName(n, locale, kindWord);
    // The template already says "on" ("{actor} changed {what} on {record}"), so a field word ending in "on"
    // ("Done on", "Left on") drops it here — the diff lines keep it (F069).
    const shown = shownFields(n.fields ?? []);
    const what = shown.length
      ? shown
          .map(fieldWord)
          .map((w) => w.replace(/ on$/i, ''))
          .join(listSeparator(locale))
      : t('notifications.someDetails');
    // a notice whose label has words of its own: a note shared by name (it rides the note-mention kind and its
    // setting), and the due alert's second notice once the day has passed (D, 26 Oct)
    const byLabel: Record<string, string> = {
      'notify.note_shared': 'notifications.kinds.note_shared',
      'alert.overdue': 'notifications.kinds.alert_overdue',
    };
    // a due-date notice says where its day stands now: overdue, due today, or coming due
    const due = dueState(n, now);
    const key =
      (n.label_key && byLabel[n.label_key]) ||
      (due && due !== 'coming' ? `notifications.kinds.due_${due}` : `notifications.kinds.${n.kind}`);
    // V761: a question that says what is asked for and by when, and an answer that is a Yes or a No, say so
    const asks = askWords(n, locale);
    if (asks) {
      const by = asks.by ? formatDate(asks.by, locale, { dateStyle: 'medium' }) : '';
      return [
        t(`notifications.kinds.${n.kind}`, { actor, record }),
        asks.kind ?? (asks.yes === null ? null : t(asks.yes ? 'common.yes' : 'common.no')),
        by ? t('record.comments.byDay', { day: by }) : null,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    // the Thursday weekly item names how many done tasks wait to be logged (N7): the count the alert carries
    const count = Number((n.label_args as Record<string, unknown> | null)?.count ?? 0) || 0;
    return t.has(key) ? t(key, { actor, what, record, count }) : t('notifications.kinds.other', { actor, record });
  };
  // Where an item opens: its record's page, else — for the Thursday weekly item, which names no record — the weekly
  // review, where those done tasks are logged (N7). A row with no page of its own opens the record it lives on (V858).
  const hrefOf = (n: Notification) =>
    entityRoute(n.home?.entity ?? n.entity, n.home?.id ?? n.entity_id) ??
    (n.kind === 'alert_weekly_unlogged' ? '/my-day/week' : null);
  const detailOf = (n: Notification) =>
    n.label_key && t.has(`activity.labels.${n.label_key}`)
      ? t(`activity.labels.${n.label_key}`, (n.label_args ?? {}) as Record<string, string | number>)
      : // V858: what was added to the record the line names ("Task added", "Note added")
        n.change?.action === 'insert' && t.has(`entity.${n.change.entity}`)
        ? t('activity.actions.insert', { what: t(`entity.${n.change.entity}`) })
        : null;
  // Landing 34 (item 10): the record's page is asked for FIRST and the shell told (the top bar's Loading shows at
  // once); marking the item read is a write of its own and goes beside it — waiting for that write held the move back
  // by a whole trip to the database, so a tap on a notice opened nothing for seconds.
  const openItem = async (ids: string[], href: string) => {
    if (navStartedTo(href)) router.push(href);
    onOpenChange(false);
    if (ids.length) await act(() => markRead(ids));
  };
  // the current time, as the panel opens: the day groups and the snooze days come from it. Before, this was the
  // session's last_seen_at — frozen at page load — so a page left open past midnight grouped today's notices under
  // yesterday and snoozed until the wrong tomorrow (F237).
  const now = new Date();
  const tomorrowName = tomorrowDayName(now, locale, weekend);
  const groups = (['today', 'yesterday', 'earlier'] as const)
    .map((g) => ({
      key: g,
      items: shownItems((items ?? []).filter((n) => groupOf(n.created_at, now) === g)),
    }))
    .map((g) => ({ ...g, unread: g.items.filter((s) => s.unread).length }));
  const unreadShown = (items ?? []).filter((n) => !n.read_at).map((n) => n.id);
  const unreadHere = unreadShown.length > 0;

  return (
    <>
      <RD.Root open={open} onOpenChange={onOpenChange}>
        <RD.Portal>
          <RD.Overlay className="motion-scrim fixed inset-0 z-40 bg-scrim" />
          <RD.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              // Focus goes back to the bell that opened the panel (M93), whatever had it inside.
              e.preventDefault();
              document.querySelector<HTMLElement>('[data-bell]')?.focus();
            }}
            className="motion-panel fixed inset-y-0 end-0 z-50 flex w-[480px] max-w-full flex-col border-s border-border bg-raised text-text shadow-2 focus:outline-none sm:rounded-s-xl"
            data-notifications-panel
          >
            <header className="border-b border-border px-6 pb-3 pt-4 max-sm:px-4">
              <div className="flex items-center gap-3">
                <RD.Title className="min-w-0 flex-1 truncate font-display text-xl font-semibold leading-7 text-strong">
                  {t('notifications.title')}
                </RD.Title>
                <Button
                  size="sm"
                  disabled={!unreadHere}
                  onClick={() => void act(() => markRead(unreadShown))}
                  data-notifications-mark-all
                >
                  {t('notifications.markAllRead')}
                </Button>
                <RD.Close asChild>
                  <IconButton label={t('common.close')} icon={<X />} size="sm" data-panel-close />
                </RD.Close>
              </div>
              {/* the tabs have the whole width of their own row: beside the two buttons a phone left them 164 px (QA-565) */}
              <Tabs
                fill
                className="mt-2"
                label={t('notifications.title')}
                value={tab}
                onValueChange={(v) => onTabChange(v as NotificationTab)}
                tabs={NOTIFICATION_TABS.map((k) => ({
                  value: k,
                  label: t(`notifications.tabs.${k}`),
                  count: tabUnread(k) || undefined,
                }))}
              />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
              {failed ? (
                <DataState kind="failed" what={t('notifications.title')} onRetry={() => void reload()} />
              ) : items === null ? (
                <DataState kind="loading" what={t('notifications.title')} />
              ) : items.length === 0 ? (
                <DataState kind="empty" what={t('notifications.title')} message={t('notifications.none')} />
              ) : (
                groups
                  .filter((g) => g.items.length)
                  .map((g) => (
                    <section key={g.key} className="mb-2" data-notifications-group={g.key}>
                      <h3
                        className="flex items-baseline gap-2 px-3 pb-1 pt-2 text-xs font-semibold text-muted"
                        data-notifications-group-head
                      >
                        <span>{t(`notifications.groups.${g.key}`)}</span>
                        {g.unread ? (
                          <span className="font-normal" data-notifications-group-unread>
                            {t('notifications.groupUnread', { count: g.unread })}
                          </span>
                        ) : null}
                      </h3>
                      <ul className="flex flex-col">
                        {g.items.map((s) => {
                          const n = s.newest;
                          const href = hrefOf(n);
                          const line = wordsOf(n, now);
                          const detail =
                            n.kind === 'commented'
                              ? [t('notifications.commentGroup', { count: s.count }), s.preview]
                                  .filter(Boolean)
                                  .join(' · ')
                              : detailOf(n);
                          return (
                            <li
                              key={s.key}
                              className={cn(
                                'flex items-start gap-2.5 rounded-md px-3 py-2.5 text-sm',
                                s.unread && 'bg-accent-soft/40',
                              )}
                              data-notification={n.id}
                              data-unread={s.unread ? '' : undefined}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'mt-1.5 size-2 shrink-0 rounded-pill',
                                  s.unread ? 'bg-primary' : 'bg-transparent',
                                )}
                              />
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                {href ? (
                                  <Link
                                    href={href}
                                    className="font-medium hover:underline"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      void openItem(s.unreadIds, href);
                                    }}
                                    data-notification-link
                                  >
                                    {line}
                                  </Link>
                                ) : (
                                  <span className="font-medium">{line}</span>
                                )}
                                <span className="text-xs text-muted">
                                  {[
                                    detail,
                                    formatDate(new Date(n.created_at), locale, {
                                      dateStyle: g.key === 'earlier' ? 'medium' : undefined,
                                      timeStyle: 'short',
                                    }),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              </span>
                              {s.unread ? (
                                <IconButton
                                  label={t('notifications.markRead')}
                                  icon={<Check />}
                                  size="sm"
                                  onClick={() => void act(() => markRead(s.ids))}
                                  data-notification-mark-read
                                />
                              ) : null}
                              <Menu>
                                <MenuTrigger asChild>
                                  <IconButton
                                    label={t('notifications.snooze')}
                                    icon={<Clock />}
                                    size="sm"
                                    data-notification-snooze
                                  />
                                </MenuTrigger>
                                <MenuContent>
                                  <MenuItem
                                    onSelect={() =>
                                      void act(() => snooze(s.ids, snoozeUntilTomorrow(now, weekend, rule)))
                                    }
                                  >
                                    {tomorrowName
                                      ? t('notifications.snoozeDay', { day: tomorrowName, time: rule.back_at })
                                      : t('notifications.snoozeTomorrow', { time: rule.back_at })}
                                  </MenuItem>
                                  <MenuItem
                                    onSelect={() => void act(() => snooze(s.ids, snoozeForAWeek(now, weekend, rule)))}
                                  >
                                    {t('notifications.snoozeWeek', {
                                      days: rule.week_days,
                                      when: formatDate(weekOutDay(riyadhDay(now), weekend, rule), locale, {
                                        weekday: 'short',
                                        day: 'numeric',
                                        month: 'short',
                                        year: undefined,
                                      }),
                                    })}
                                  </MenuItem>
                                  <MenuItem
                                    onSelect={() => {
                                      setDay('');
                                      setPicking(s.ids);
                                    }}
                                  >
                                    {t('notifications.snoozeDate')}
                                  </MenuItem>
                                </MenuContent>
                              </Menu>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))
              )}
              {!failed && items !== null && older > 0 ? (
                <p className="px-3 pb-3 pt-1 text-xs text-muted" data-notifications-older>
                  {t('notifications.older', { count: older })}
                </p>
              ) : null}
            </div>
          </RD.Content>
        </RD.Portal>
      </RD.Root>
      <Dialog
        open={picking !== null}
        onOpenChange={(o) => !o && setPicking(null)}
        title={t('notifications.snoozeUntil')}
        size="sm"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button onClick={() => setPicking(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!day}
              onClick={() => {
                const ids = picking!;
                setPicking(null);
                void act(() => snooze(ids, new Date(`${day}T${rule.back_at}:00+03:00`)));
              }}
              data-notification-snooze-save
            >
              {t('notifications.snooze')}
            </Button>
          </>
        }
      >
        <Field label={t('notifications.snoozeUntil')}>
          {(p) => (
            <DatePicker
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              value={day || undefined}
              min={plusDays(now, 1)}
              max={plusDays(now, rule.longest_days)}
              onChange={(v) => setDay(v ?? '')}
              chips="none"
              inputProps={{ autoFocus: true }}
            />
          )}
        </Field>
      </Dialog>
    </>
  );
}
