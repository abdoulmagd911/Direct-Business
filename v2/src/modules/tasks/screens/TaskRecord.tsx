'use client';
import { AlarmClockPlus, Check, Megaphone, Pencil, Trash2, Trophy, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { command } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { clip, formatDate } from '@/core/i18n/format';
import { useRules } from '@/core/settings/app-flags';
import { avatarOf } from '@/modules/org/types';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { FromNoteChip } from '@/modules/my-day/screens/NoteBits';
import type { FromNote } from '@/modules/my-day/types';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { Select } from '@/ui/Select';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';
import { OpenAskChips, RecordHeaderCounts } from '@/ui/record/Comments';
import { FilesSection, type RecordFile } from '@/ui/record/FilesSection';
import { openQuickCapture } from '@/modules/my-day/quick-capture';
import { FollowUpChips } from '@/ui/record/FollowUp';
import type { HistoryRow } from '@/ui/record/history';
import type { KeyFigure } from '@/ui/record/KeyFigures';
import { RailField, RailSection } from '@/ui/record/Rail';
import { RecordPage } from '@/ui/record/RecordPage';
import { navStartedTo } from '@/ui/shell/nav-pending';
import type { TaskLookups } from '../load';
import {
  STATUS_TONE,
  TITLE_MAX,
  achievementStrip,
  dueState,
  riyadhDay,
  statusView,
  taskIsTestOwned,
  whereChanges,
} from '../rules';
import type { TaskComments as Comments, TaskDetail } from '../types';
import { Checklist } from './Checklist';
import { Delegate } from './Delegate';
import { TaskComments } from './TaskComments';
import { Escalate } from './Escalate';
import { StarMark, StarToggle } from './StarToggle';
import { StatusMenu, statusName, useStatusMove } from './StatusControl';
import { DeputyField, HelpersField, OwnerPicker } from './TaskPeople';
import { useCommandWords, useNames } from './words';

export type TaskRecordData = {
  task: TaskDetail;
  tab: string;
  /** The Discussion filter the record opened with ('files' from the header's files count). */
  filter?: string;
  history: HistoryRow[] | null;
  /** The comments (V657); null when they could not be read. */
  comments: Comments | null;
  /** The task's files (null when they could not be read); the header's files count and the Discussion stream read them. */
  files: RecordFile[] | null;
  /** The note (or idea) the task was made from, for a reader who may see that note (V454, Landing 61); else null. */
  fromNote?: FromNote | null;
  lookups: TaskLookups;
};

const TABS = ['overview', 'discussion', 'history', 'items'] as const;
/** The old tab addresses still land on the right tab: ?tab=comments is the Discussion, ?tab=activity is the History. */
const TAB_ALIASES: Record<string, string> = { comments: 'discussion', activity: 'history' };

/**
 * A task's record (V95): the title, its number and where it belongs; its status (a menu of moves — V401) and flags;
 * three key figures; Done and Edit. Tabs Overview · Discussion · History · Action items; the rail holds every property.
 * Related lives in Overview as a section (Phase 4, the one layout: at most one record-specific tab — Items).
 */
export function TaskRecord({ data }: { data: TaskRecordData }) {
  const t = useTranslations();
  const router = useRouter();
  const me = useMe();
  const { task, history, comments, files, lookups, fromNote } = data;
  const names = useNames(lookups.org, lookups.partners, lookups.projects);
  const tab = (TABS as readonly string[]).includes(TAB_ALIASES[data.tab] ?? data.tab)
    ? (TAB_ALIASES[data.tab] ?? data.tab)
    : 'overview';
  const discussionFilter =
    data.filter === 'files' || data.filter === 'questions' ? (data.filter as 'files' | 'questions') : undefined;
  const today = riyadhDay(new Date());
  const view = statusView(task);
  const rules = useRules();
  const due = dueState(task, today, rules.urgent_days);
  const closed = task.meaning === 'done' || task.meaning === 'cancelled';
  const move = useStatusMove(task, lookups.statuses);
  // Details' pickers (V287): helpers by whoever may edit the task, the owner by whoever gives work (`tasks.assign` —
  // or `tasks.assign_own` on a task of their own, FIX-03 P1b). The wider capability unlocks nothing else: the Team
  // view, backfill-for-others and the load figures still ask for `tasks.assign` (rules.ts).
  const mayHelp = task.can_edit && !closed;
  // Landing 33 (O-3): a task is handed over by its Responsible only — the row says whether that is the reader. A task
  // with no Responsible yet is placed by whoever gives work (`tasks.assign`).
  const mayGive = me.capabilities.includes('tasks.assign') || me.capabilities.includes('tasks.assign_own');
  const mayAssign = !closed && !!task.can_hand_over && mayGive;
  const mayPlace = mayHelp && !task.owner_id && me.capabilities.includes('tasks.assign');
  // Landing 33 (B3): the deputy acts too — the status moves for whoever may edit, or the deputy.
  const mayAct = task.can_act ?? task.can_edit;
  const [editing, setEditing] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [delegating, setDelegating] = useState(false);
  const [removing, setRemoving] = useState(false);
  // how many of my follow-ups the chip row shows: with one there, an empty Notes says "No other notes"
  const [followUps, setFollowUps] = useState(0);
  // the Comments tab's own count while it is open, so the tab's number follows an add or a delete at once
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const status = lookups.statuses.find((s) => s.key === task.status);
  const inProgressStatus = lookups.statuses.find((s) => s.meaning === 'in_progress' && s.active);
  const statusLabel =
    view === 'blocked' ? t('pages.tasks.blocked') : status ? statusName(status, names.locale) : names.status(task);
  const date = (d: string | null) => (d ? formatDate(d, names.locale) : '');
  const people = Object.fromEntries((lookups.org?.people ?? []).map((p) => [p.id, avatarOf(p, names.locale)]));
  const where = task.project_id
    ? names.project(task.project_id)
    : task.partner_id
      ? names.partner(task.partner_id)
      : '';
  // Action items have their own tab (with its count), so no figure repeats them; Due is a figure, not a Details line
  const figures: KeyFigure[] = [
    { key: 'due', label: t('pages.tasks.fields.due'), value: task.due_on ? date(task.due_on) : '—' },
    {
      key: 'last',
      label: t('pages.tasks.fields.lastActivity'),
      value: task.last_activity_on ? date(task.last_activity_on) : '—',
    },
  ];

  const chips = (
    <>
      {/* the importance star (Phase 1): a 44 px tap for whoever may change the task, a plain mark for one who
          only helps — the row now carries it (work.task_row 'starred'). */}
      {task.can_edit ? (
        <StarToggle id={task.id} door="task_star" starred={task.starred} title={task.title} number={task.number} />
      ) : (
        <StarMark starred={task.starred} />
      )}
      <StatusMenu task={task} statuses={lookups.statuses} label={statusLabel} canEdit={mayAct} />
      {due === 'overdue' ? <StatusChip tone="danger">{t('status.overdue')}</StatusChip> : null}
      {task.stale ? <StatusChip tone="warning">{t('pages.tasks.flags.stale')}</StatusChip> : null}
      {task.escalated ? <StatusChip tone="warning">{t('pages.tasks.escalate.flag')}</StatusChip> : null}
      {task.past_work ? <StatusChip tone="neutral">{t('pages.tasks.flags.pastWork')}</StatusChip> : null}
      {/* FIX-05 (F-B1-06): the priority is shown whenever the task has one — before, the chip only drew for an
          executive directive, so a stored priority was invisible on the record. */}
      {task.priority ? (
        <StatusChip tone="info">
          {(names.locale === 'ar' ? task.priority_ar : task.priority_en) ?? task.priority}
        </StatusChip>
      ) : null}
      {fromNote ? <FromNoteChip note={fromNote} /> : null}
      <FollowUpChips entity="task" id={task.id} onCount={setFollowUps} />
      <OpenAskChips
        items={(comments?.comments ?? []).filter((c) => c.question_open)}
        personName={names.person}
        href={`/tasks/${task.number}?tab=discussion`}
      />
      <RecordHeaderCounts
        comments={commentCount ?? comments?.comments.length ?? null}
        files={files?.length ?? null}
        href={(f) => `/tasks/${task.number}?tab=discussion${f === 'files' ? '&filter=files' : ''}`}
      />
    </>
  );
  // Mark done stays the one main action (V630). Done and Edit are the visible buttons; Follow up, Delegate,
  // Remove and Log achievement sit behind one ⋯ menu that exists on desktop and on phone (Phase 0.1).
  // Need help (Phase 5, Escalate renamed in place) is a labelled button for whoever may change an open task, its
  // one line of what it does as its title (E, 26 Oct): no longer in the ⋯ menu.
  const follow = { entity: 'task' as const, id: task.id, label: `${task.number} · ${task.title}` };
  const escalatable = task.can_edit && !closed;
  // Log achievement is offered on a done task only — and never once the task is already logged (FIX-35:
  // has_achievement gates the menu, so a second achievement cannot be created for the same task); it opens the same
  // form address the strip uses (Phase 1). It goes to the task's own people with Own on KPIs — its owner, its creator,
  // a helper — or to someone with Full on KPIs: the database refuses anyone else's link to the task
  // (achievement.task_not_yours), so a colleague who merely sees the done task is not offered it (owner 13 Nov).
  const kpisLevel = me.levels.kpis ?? 'none';
  const onTask =
    task.owner_id === me.person.id || task.created_by === me.person.id || task.helpers.includes(me.person.id);
  const canLog = kpisLevel === 'full' || (kpisLevel === 'own' && onTask);
  // The persistent strip (Phase 1, CUJ 7): a done, nudge-eligible task closed after this build ships shows it
  // until its achievement is logged or it is dismissed; a dismissed one shows its Undo line instead.
  const strip = canLog ? achievementStrip(task, rules.nudge) : 'hide';
  const logAchievementUrl = `/kpis/achievements/new?title=${encodeURIComponent(clip(task.title, 300))}&task=${task.id}`;
  // a move made in code says so to the shell, so its Loading shows at once (Landing 34, item 10)
  const openLog = () => {
    if (navStartedTo(logAchievementUrl)) router.push(logAchievementUrl);
  };
  // Remove is test-only: the task's owner or creator is a TEST user. The server refuses
  // anything else, so this only hides the control on real tasks; it never decides access.
  const words = useCommandWords();
  const mayRemove = task.can_edit && taskIsTestOwned(task, lookups.org?.people ?? []);
  const reasonWords = {
    reason: t('pages.tasks.dialogs.reason'),
    save: t('pages.tasks.actions.save'),
    cancel: t('pages.tasks.actions.cancel'),
    reasonRequired: t('pages.tasks.dialogs.reasonRequired'),
  };
  const remove = async (why: string) => {
    await command(
      words(t('removed')),
      () =>
        rpc('test_tasks_remove', { p_ids: [task.id], p_reason: why }) as Promise<{
          request_id?: string | null;
        }>,
      {
        // Landing 64 (B12's family): the list is read again once the move has been asked for — the refresh the
        // command asks before this step belongs to the page being left and is dropped by the move
        after: () => {
          if (navStartedTo('/tasks')) router.push('/tasks');
          router.refresh();
        },
      },
    );
  };
  // Dismiss the task from the achievement nudge, or bring it back (Phase 1): one request, Undo offered.
  const dismissStrip = async (dismissed: boolean) => {
    await command(
      words(t(dismissed ? 'pages.tasks.achievementStrip.dismissedDone' : 'pages.tasks.achievementStrip.restoredDone')),
      () =>
        rpc('task_nudge_dismiss', { p_id: task.id, p_dismissed: dismissed }) as Promise<{
          request_id?: string | null;
        }>,
    );
  };
  // Acknowledge the flag (Phase 5): only the manager the task was flagged to sees this; it clears the flag and
  // tells the person who flagged it. One request, Undo offered.
  const acknowledge = async () => {
    await command(
      words(t('pages.tasks.escalate.acknowledged')),
      () => rpc('escalate_acknowledge', { p_id: task.id }) as Promise<{ request_id?: string | null }>,
    );
  };
  const actions = (
    <>
      {mayAct && !closed && move.markDone ? (
        <Button
          variant="primary"
          icon={<Check />}
          onClick={() => void move.markDone?.()}
          loading={move.busy}
          data-mark-done
        >
          {t('pages.tasks.markDoneShort')}
        </Button>
      ) : null}
      {/* On a phone the row holds Done, Need help and the ⋯: Edit goes behind the dots (V641, V633), since four
          buttons do not fit one row at 375 px and the dots would sit alone on a second one. */}
      {task.can_edit ? (
        <Button icon={<Pencil />} className="max-sm:hidden" onClick={() => setEditing(true)} data-edit-task-open>
          {t('common.edit')}
        </Button>
      ) : null}
      {escalatable ? (
        <Button
          icon={<Megaphone />}
          title={t('pages.tasks.escalate.what')}
          onClick={() => setEscalating(true)}
          data-escalate-open
        >
          {t('pages.tasks.escalate.open')}
        </Button>
      ) : null}
      {task.escalated && me.person.id === task.escalated_to ? (
        <Button icon={<Check />} onClick={() => void acknowledge()} data-escalate-acknowledge>
          {t('pages.tasks.escalate.acknowledge')}
        </Button>
      ) : null}
      <Menu>
        <MenuTrigger asChild>
          <Button aria-label={t('common.more')} data-task-more>
            ⋯
          </Button>
        </MenuTrigger>
        <MenuContent>
          {task.can_edit ? (
            <MenuItem icon={<Pencil />} className="sm:hidden" onSelect={() => setEditing(true)} data-menu-edit>
              {t('common.edit')}
            </MenuItem>
          ) : null}
          <MenuItem icon={<AlarmClockPlus />} onSelect={() => openQuickCapture({ about: follow })} data-menu-follow-up>
            {t('record.followUp')}
          </MenuItem>
          {mayAssign ? (
            <MenuItem icon={<UserPlus />} onSelect={() => setDelegating(true)} data-menu-delegate>
              {t('pages.tasks.delegate.open')}
            </MenuItem>
          ) : null}
          {task.meaning === 'done' && canLog && !task.has_achievement ? (
            <MenuItem icon={<Trophy />} onSelect={() => openLog()} data-menu-log-achievement>
              {t('pages.achievements.offerAction')}
            </MenuItem>
          ) : null}
          {mayRemove ? (
            <MenuItem icon={<Trash2 />} onSelect={() => setRemoving(true)} data-menu-remove>
              {t('common.remove')}
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
      {mayAct ? move.dialogs : null}
      {mayRemove ? (
        <ReasonDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t('pages.tasks.dialogs.remove')}
          destructive
          words={reasonWords}
          onSave={async (why) => {
            await remove(why);
            setRemoving(false);
          }}
        />
      ) : null}
    </>
  );

  const rail = (
    <RailSection title={t('record.details')}>
      <RailField label={t('pages.tasks.fields.status')}>
        <StatusChip tone={STATUS_TONE[view]}>{statusLabel}</StatusChip>
      </RailField>
      <RailField label={t('pages.tasks.fields.responsible')}>
        {mayPlace ? (
          <OwnerPicker task={task} people={lookups.org?.people ?? []} locale={names.locale} />
        ) : (
          <span className="flex flex-wrap items-center gap-2" data-responsible>
            <span>{names.person(task.owner_id)}</span>
            {mayAssign ? (
              <Button size="sm" onClick={() => setDelegating(true)} data-hand-over-open>
                {t('pages.tasks.delegate.open')}
              </Button>
            ) : null}
          </span>
        )}
      </RailField>
      <RailField label={t('pages.tasks.fields.deputy')} empty={!mayHelp && !task.deputy_id} add={<span>—</span>}>
        {mayHelp ? (
          <DeputyField task={task} people={lookups.org?.people ?? []} locale={names.locale} />
        ) : task.deputy_id ? (
          <span data-deputy>{names.person(task.deputy_id)}</span>
        ) : null}
      </RailField>
      <RailField label={t('pages.tasks.fields.helpers')} empty={!mayHelp && !task.helpers.length} add={<span>—</span>}>
        {mayHelp ? (
          <HelpersField task={task} people={lookups.org?.people ?? []} locale={names.locale} />
        ) : (
          task.helpers.map((h) => names.person(h)).join(', ')
        )}
      </RailField>
      <RailField label={t('pages.tasks.fields.start')} empty={!task.start_on} add={<span>—</span>}>
        {date(task.start_on)}
      </RailField>
      <RailField
        label={t('pages.tasks.fields.client')}
        empty={!task.partner_id}
        add={<span>{t('pages.tasks.internalWork')}</span>}
      >
        {names.partner(task.partner_id)}
      </RailField>
      <RailField label={t('pages.tasks.fields.project')} empty={!task.project_id} add={<span>—</span>}>
        {names.project(task.project_id)}
      </RailField>
      <RailField label={t('pages.tasks.fields.type')} empty={!task.type} add={<span>—</span>}>
        {names.locale === 'ar' ? task.type_ar : task.type_en}
      </RailField>
      {/* FIX-05 (F-B1-06): the priority sits in Details with the other stored fields, so it is visible even
          where the header chips are not the first thing read. */}
      <RailField label={t('pages.tasks.fields.priority')} empty={!task.priority} add={<span>—</span>}>
        {(names.locale === 'ar' ? task.priority_ar : task.priority_en) ?? task.priority}
      </RailField>
      <RailField label={t('pages.tasks.fields.raised')}>{date(task.happened_on)}</RailField>
      <RailField label={t('pages.tasks.fields.number')}>
        <span className="font-data">{task.number}</span>
      </RailField>
    </RailSection>
  );

  return (
    <>
      <RecordPage
        crumbs={[{ label: t('nav.tasks'), href: '/tasks' }]}
        back={{ href: '/tasks', label: t('record.back') }}
        title={task.title}
        subtitle={[task.number, where].filter(Boolean).join(' · ')}
        chips={chips}
        figures={figures}
        actions={actions}
        tabs={TABS.map((k) => ({
          key: k,
          label: t(`pages.tasks.tabs.${k}`),
          count:
            k === 'items'
              ? task.action_items.length
              : k === 'discussion'
                ? (commentCount ?? comments?.comments.length ?? undefined)
                : undefined,
        }))}
        tab={tab}
        tabHref={(k) => (k === 'overview' ? `/tasks/${task.number}` : `/tasks/${task.number}?tab=${k}`)}
        // Landing 34 (item 23): on a phone the sections stay on ONE row that scrolls inside itself — "Action items 0"
        // dropped to a second row in a taller pale box (RecordPage's `tabsOneRow`, shared with the partner record)
        tabsOneRow
        rail={rail}
        words={{ tabs: t('record.tabs'), notMeasured: t('common.notMeasured') }}
      >
        {tab === 'overview' ? (
          <div className="flex flex-col gap-6" data-overview>
            {strip === 'show' ? (
              <div
                className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-raised px-4 py-3"
                data-achievement-strip
              >
                <p className="min-w-0 flex-1 text-base">{t('pages.tasks.achievementStrip.text')}</p>
                <Button variant="primary" onClick={() => openLog()} data-strip-log>
                  {t('pages.achievements.offerAction')}
                </Button>
                <Button variant="ghost" onClick={() => void dismissStrip(true)} data-strip-dismiss>
                  {t('pages.tasks.achievementStrip.not')}
                </Button>
              </div>
            ) : null}
            {strip === 'dismissed' ? (
              <div
                className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface px-4 py-3"
                data-achievement-strip-dismissed
              >
                <p className="min-w-0 flex-1 text-base text-muted">{t('pages.tasks.achievementStrip.dismissed')}</p>
                <Button variant="ghost" onClick={() => void dismissStrip(false)} data-strip-restore>
                  {t('pages.tasks.achievementStrip.undo')}
                </Button>
              </div>
            ) : null}
            {view === 'blocked' ? (
              <div className="rounded-md border border-warning/40 bg-warning-soft px-4 py-3" data-blocked-reason>
                <p className="text-sm font-semibold">
                  {t('pages.tasks.blockedSince', { date: date(task.blocked_on) })}
                </p>
                <p className="break-words text-base">{task.blocked_reason}</p>
                {/* Unblock is resuming it (F019, D47): the In progress move, which clears the blocked reason — not
                    a generic Try-again on whatever blocked it. */}
                {mayAct && inProgressStatus ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="mt-2"
                    loading={move.busy}
                    onClick={() => void move.choose({ kind: 'status', status: inProgressStatus })}
                    data-task-unblock
                  >
                    {t('pages.tasks.unblock')}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {task.meaning === 'cancelled' && task.cancelled_reason ? (
              <div className="rounded-md border border-border bg-surface px-4 py-3" data-cancelled-reason>
                <p className="text-sm font-semibold">{t('pages.tasks.board.cancelledLabel')}</p>
                <p className="break-words text-base">{task.cancelled_reason}</p>
              </div>
            ) : null}
            {/* FIX-26 F031: the flag note itself — who asked for help, when, and in their own words — so the
                manager reads it on the task page, not just the flag. */}
            {task.escalated ? (
              <div className="rounded-md border border-warning/40 bg-warning-soft px-4 py-3" data-need-help-note>
                <p className="text-sm font-semibold">
                  {t('pages.myDay.waiting.needHelp')}
                  {task.escalated_by ? ` · ${names.person(task.escalated_by)}` : ''}
                  {task.escalated_at ? ` · ${date(task.escalated_at)}` : ''}
                </p>
                {task.escalated_note ? (
                  <p className="break-words whitespace-pre-wrap text-base">{task.escalated_note}</p>
                ) : (
                  <p className="text-base text-muted">{t('pages.tasks.escalate.noNote')}</p>
                )}
              </div>
            ) : null}
            <section className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{t('pages.tasks.fields.notes')}</h2>
              {task.notes ? (
                <p className="whitespace-pre-wrap break-words text-base">{task.notes}</p>
              ) : (
                <p className="text-base text-muted" data-no-notes>
                  {t(followUps ? 'pages.tasks.noOtherNotes' : 'pages.tasks.noNotes')}
                </p>
              )}
            </section>
            <section className="flex flex-col gap-2" data-status-history>
              <h2 className="text-lg font-semibold">{t('pages.tasks.statusHistory')}</h2>
              {task.status_history.length ? (
                <ul className="flex flex-col gap-2">
                  {task.status_history.map((c, i) => {
                    const to = lookups.statuses.find((s) => s.key === c.to);
                    return (
                      <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-muted">{date(c.happened_on)}</span>
                        <span>{names.person(c.by)}</span>
                        <StatusChip tone={STATUS_TONE[c.blocked ? 'blocked' : c.meaning]}>
                          {c.blocked ? t('pages.tasks.blocked') : to ? statusName(to, names.locale) : c.to}
                        </StatusChip>
                        {c.reason ? <span className="break-words text-muted">{c.reason}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-base text-muted">{t('pages.tasks.noStatusChanges')}</p>
              )}
            </section>
            <section className="flex flex-col gap-2" data-handovers>
              <h2 className="text-lg font-semibold">{t('pages.tasks.handovers.title')}</h2>
              {task.handovers?.length ? (
                <ul className="flex flex-col gap-2">
                  {task.handovers.map((h, i) => (
                    <li key={i} className="flex flex-col gap-0.5 text-sm" data-handover>
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="text-muted">{date(h.happened_on)}</span>
                        <span className="font-medium">
                          {h.from
                            ? t('pages.tasks.handovers.moved', {
                                from: names.person(h.from),
                                to: names.person(h.to),
                              })
                            : t('pages.tasks.handovers.given', { to: names.person(h.to) })}
                        </span>
                        {h.by !== h.from ? (
                          <span className="text-muted">
                            {t('pages.tasks.handovers.by', { name: names.person(h.by) })}
                          </span>
                        ) : null}
                      </span>
                      {h.reason ? (
                        <span className="break-words text-muted" dir="auto" data-handover-reason>
                          {h.reason}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-base text-muted">{t('pages.tasks.handovers.none')}</p>
              )}
            </section>
            {/* Related lives here now (Phase 4, the one layout): its own tab is gone. */}
            <div className="flex flex-col gap-4" data-related>
              <RailSection title={t('pages.tasks.tabs.related')}>
                <RailField
                  label={t('pages.tasks.fields.client')}
                  empty={!task.partner_id}
                  add={<span>{t('pages.tasks.internalWork')}</span>}
                >
                  {names.partner(task.partner_id)}
                </RailField>
                <RailField label={t('pages.tasks.fields.project')} empty={!task.project_id} add={<span>—</span>}>
                  {names.project(task.project_id)}
                </RailField>
                <RailField label={t('pages.tasks.fields.references')} empty={!task.refs.length} add={<span>—</span>}>
                  {task.refs
                    .map((r) => `${names.locale === 'ar' && r.system_ar ? r.system_ar : r.system_en} ${r.value}`)
                    .join(', ')}
                </RailField>
                {/* FIX-35: the achievement logged from this task, where the reader may see it. */}
                {task.achievement_number ? (
                  <RailField label={t('pages.tasks.fields.achievement')}>
                    <Link
                      href={`/kpis/achievements/${task.achievement_id}`}
                      className="text-link hover:underline"
                      data-task-achievement
                    >
                      <span className="font-data">{task.achievement_number}</span>
                      {task.achievement_title ? ` · ${task.achievement_title}` : ''}
                    </Link>
                  </RailField>
                ) : null}
              </RailSection>
            </div>
          </div>
        ) : null}
        {tab === 'discussion' ? (
          <div className="flex flex-col gap-6" data-discussion>
            {comments ? (
              <TaskComments
                task={task}
                data={comments}
                personName={names.person}
                locale={names.locale}
                people={(lookups.org?.people ?? []).map((p) => ({ id: p.id, name: names.person(p.id) }))}
                onCount={setCommentCount}
                files={files}
                onFilesRetry={() => router.refresh()}
                initialFilter={discussionFilter}
                projects={lookups.projects.map((p) => ({ id: p.id, name: p.name_en, number: p.number }))}
              />
            ) : (
              <DataState
                kind="failed"
                message={t('state.failed', { what: t('pages.tasks.tabs.discussion') })}
                onRetry={() => router.refresh()}
                retryLabel={t('common.tryAgain')}
              />
            )}
            <FilesSection
              entity="task"
              recordId={task.id}
              kinds={[{ kind: 'evidence', purpose: 'evidence', label: t('record.files.kinds.evidence') }]}
              files={files}
              mayWrite={task.can_edit}
              onDone={() => router.refresh()}
              title={t('record.files.title')}
            />
          </div>
        ) : null}
        {tab === 'history' ? (
          history ? (
            history.length ? (
              <ActivityTimeline
                rows={history}
                people={people}
                describe={(field, v) => {
                  // the task's own ids in words (B): its status, client and project by name, never an id
                  if (typeof v !== 'string' || !v) return null;
                  if (field === 'status_id') {
                    const s = lookups.statuses.find((x) => x.id === v);
                    return s ? (names.locale === 'ar' ? s.name_ar : s.name_en) : null;
                  }
                  if (field === 'partner_id') return names.partner(v) || null;
                  if (field === 'project_id') return names.project(v) || null;
                  return null;
                }}
              />
            ) : (
              <DataState kind="empty" message={t('record.noActivity')} />
            )
          ) : (
            <DataState
              kind="failed"
              message={t('state.failed', { what: t('pages.tasks.tabs.history') })}
              onRetry={() => router.refresh()}
              retryLabel={t('common.tryAgain')}
            />
          )
        ) : null}
        {tab === 'items' ? <Checklist task={task} personName={names.person} locale={names.locale} /> : null}
      </RecordPage>
      <EditTask
        open={editing}
        onOpenChange={setEditing}
        task={task}
        lookups={lookups}
        mayHelp={mayHelp}
        mayPlace={mayPlace}
        // Hand over has its own box (a reason is required, Landing 33): Edit closes and that box opens
        onHandOver={
          mayAssign
            ? () => {
                setEditing(false);
                setDelegating(true);
              }
            : undefined
        }
      />
      <Escalate open={escalating} onOpenChange={setEscalating} task={task} org={lookups.org} />
      <Delegate open={delegating} onOpenChange={setDelegating} task={task} org={lookups.org} />
    </>
  );
}

/** What Edit needs beside the task: the names it offers, and what this reader may do with the task's people. */
type EditProps = {
  task: TaskDetail;
  lookups: TaskLookups;
  /** May change the helpers (whoever may edit an open task). */
  mayHelp: boolean;
  /** May name a Responsible on a task that has none (`tasks.assign`). */
  mayPlace: boolean;
  /** Opens Hand over; absent when this reader may not hand the task over. */
  onHandOver?: () => void;
};

/**
 * Edit the task (api.task_update, checked against the version it was opened at).
 * Landing 68 (B8): Edit offered Title, Due, Notes and Priority only — the partner, the project, the Responsible and
 * the helpers could be read on the page and changed nowhere in Edit (the partner and the project nowhere at all).
 * Now Edit holds all of them: the partner and the project are saved with the form; the Responsible and the helpers
 * are the page's own controls (Hand over with its reason, the helpers list), each saved the moment it is used, as on
 * the page.
 */
function EditTask({
  open,
  onOpenChange,
  ...rest
}: EditProps & {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { task } = rest;
  const t = useTranslations();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('pages.tasks.edit.title', { number: task.number })}
      closeLabel={t('common.close')}
      // No dirty flag here on purpose: making the dialog always dirty also blocked Escape, which the
      // phone-actions test (and a user closing a clean edit) relies on. Clearing the due date is done
      // by the dialog's own Clear button next to the field, not by the browser picker's Clear.
    >
      {open ? <TaskEditForm {...rest} onClose={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

/** The form itself (exported for its test): everything Edit holds, saved by one Save but for the people. */
export function TaskEditForm({
  task,
  lookups,
  mayHelp,
  mayPlace,
  onHandOver,
  onClose,
}: EditProps & { onClose: () => void }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const words = useCommandWords();
  const { priorities, partners, projects } = lookups;
  const people = lookups.org?.people ?? [];
  const names = useNames(lookups.org, partners, projects);
  const pick = (x: { name_en: string; name_ar: string | null }) =>
    locale === 'ar' && x.name_ar ? x.name_ar : x.name_en;
  // a task's own partner or project is always offered, by its name, even when this reader's lists do not hold it
  const partnerOptions = partners.some((p) => p.id === task.partner_id) || !task.partner_id ? partners : null;
  const projectOptions = projects.some((p) => p.id === task.project_id) || !task.project_id ? projects : null;
  const stored = {
    title: task.title,
    due_on: task.due_on ?? '',
    notes: task.notes ?? '',
    // FIX-05 (F-B1-06): the priority is editable here — before, the dialog had no Priority field, so a stored
    // priority could not be seen or changed on the record. '' is no priority; task_update clears it (list_id '').
    priority: task.priority ?? '',
    // Landing 68 (B8): where the task belongs — '' is internal work (no partner) and no project
    partner: task.partner_id ?? '',
    project: task.project_id ?? '',
  };
  const [f, setF] = useState(stored);
  const [version] = useState(task.version);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const title = f.title.trim();
    if (!title) return setError(t('pages.tasks.add.title_required'));
    if (title.length > TITLE_MAX) return setError(t('pages.tasks.add.title_too_long', { max: TITLE_MAX }));
    // only what changed is sent (the old app's lesson): an untouched field never overwrites someone else's change. A
    // box is changed when it differs from what was read, as read — never trimmed against untrimmed, which counted an
    // untouched title or notes with a stray space or line as changed — and only when the trimmed words differ too.
    const changes: Record<string, string | null> = {};
    if (f.title !== stored.title && title !== stored.title.trim()) changes.title = title;
    if (f.due_on !== stored.due_on) changes.due_on = f.due_on || null;
    if (f.notes !== stored.notes && f.notes.trim() !== stored.notes.trim()) changes.notes = f.notes.trim() || null;
    if (f.priority !== stored.priority) changes.priority = f.priority;
    Object.assign(changes, whereChanges(stored, f));
    if (!Object.keys(changes).length) return onClose();
    setBusy(true);
    await command(
      words(t('pages.tasks.edit.saved', { number: task.number })),
      () =>
        rpc('task_update', { p_id: task.id, p_values: changes as never, p_version: version }) as Promise<{
          request_id?: string | null;
        }>,
      { after: onClose },
    );
    setBusy(false);
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      data-edit-task
    >
      <Field label={t('pages.tasks.fields.title')} error={error}>
        {(p) => <Input {...p} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} name="title" />}
      </Field>
      {/* the Responsible: Hand over is its own box, with its required reason (Landing 33); a task with nobody
          yet is given one here by whoever gives work */}
      <Field label={t('pages.tasks.fields.responsible')}>
        {(p) =>
          mayPlace ? (
            <OwnerPicker task={task} people={people} locale={names.locale} />
          ) : (
            <span id={p.id} className="flex flex-wrap items-center gap-2" data-edit-responsible>
              <span>{names.person(task.owner_id)}</span>
              {onHandOver ? (
                <Button size="sm" onClick={onHandOver} data-edit-hand-over>
                  {t('pages.tasks.edit.handOver')}
                </Button>
              ) : null}
            </span>
          )
        }
      </Field>
      {mayHelp ? (
        <Field label={t('pages.tasks.fields.helpers')}>
          {() => <HelpersField task={task} people={people} locale={names.locale} />}
        </Field>
      ) : null}
      <Field label={t('pages.tasks.fields.due')}>
        {(p) => (
          <DatePicker
            id={p.id}
            describedBy={p['aria-describedby']}
            invalid={p['aria-invalid']}
            value={f.due_on || undefined}
            onChange={(v) => setF({ ...f, due_on: v ?? '' })}
            chips="due"
            name="due"
          />
        )}
      </Field>
      {partnerOptions ? (
        <Field label={t('pages.tasks.fields.client')}>
          {(p) => (
            <Select
              id={p.id}
              value={f.partner || '__none'}
              // a partner of its own choosing takes the task off its project, as in Add task (V194)
              onValueChange={(v) => setF({ ...f, partner: v === '__none' ? '' : v, project: '' })}
              options={[
                { value: '__none', label: t('pages.tasks.add.internal') },
                ...partnerOptions.map((x) => ({ value: x.id, label: pick(x) })),
              ]}
            />
          )}
        </Field>
      ) : null}
      {projectOptions && (projectOptions.length || task.project_id) ? (
        <Field label={t('pages.tasks.fields.project')}>
          {(p) => (
            <Select
              id={p.id}
              value={f.project || '__none'}
              // a project brings its own partner (V194): the partner box follows it
              onValueChange={(v) =>
                setF({
                  ...f,
                  project: v === '__none' ? '' : v,
                  partner: v === '__none' ? f.partner : '',
                })
              }
              options={[
                { value: '__none', label: t('common.none') },
                ...projectOptions.map((x) => ({ value: x.id, label: `${x.number} · ${pick(x)}` })),
              ]}
            />
          )}
        </Field>
      ) : null}
      <Field label={t('pages.tasks.fields.notes')}>
        {(p) => (
          <Textarea
            {...p}
            rows={5}
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            name="notes"
          />
        )}
      </Field>
      {priorities.length ? (
        <Field label={t('pages.tasks.fields.priority')}>
          {(p) => (
            <Select
              id={p.id}
              // Radix reads an empty value as "no value" (the placeholder case), so no priority is a
              // sentinel, as in QuickAdd — the '' itself is what task_update receives on save.
              value={f.priority || '__none'}
              onValueChange={(v) => setF({ ...f, priority: v === '__none' ? '' : v })}
              options={[
                { value: '__none', label: t('task.priority.none') },
                ...priorities.map((x) => ({
                  value: x.key,
                  label: locale === 'ar' && x.name_ar ? x.name_ar : x.name_en,
                })),
              ]}
            />
          )}
        </Field>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="primary" type="submit" loading={busy}>
          {t('common.saveChanges')}
        </Button>
      </div>
    </form>
  );
}
