'use client';
import { Check, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { command } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { clip } from '@/core/i18n/format';
import { StatusChip } from '@/ui/Chip';
import { Confirm } from '@/ui/Confirm';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { STATUS_TONE, planMove, statusMoves, statusView, type Move } from '../rules';
import type { TaskRow, TaskStatus } from '../types';
import { useCommandWords } from './words';

type Task = Pick<TaskRow, 'id' | 'number' | 'title' | 'status' | 'meaning' | 'blocked_reason' | 'open_action_items'>;

/**
 * One status move, asked the way V401 and V191 say: Blocked asks its reason, and so does Cancelled; Done with open
 * action items asks whether to close them too. Every move is one request through api.task_status_set, with Undo.
 */
export function useStatusMove(task: Task, statuses: TaskStatus[]) {
  const t = useTranslations();
  const locale = useLocale();
  const words = useCommandWords();
  const [reasoning, setReasoning] = useState<Move | null>(null);
  const [closing, setClosing] = useState<{ move: Move; count: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (args: { p_status: string; p_reason?: string; p_close_items?: boolean }, done: string) => {
    setBusy(true);
    // The Done toast carries no Log achievement button any more (Phase 0.3): the persistent strip (Phase 1)
    // replaces it, and the Log achievement action lives on the done task's page. A refused move has no toast
    // to carry it (the Architect's ask of 16 Oct, V384).
    await command(
      words(done),
      () =>
        rpc('task_status_set', { p_id: task.id, ...args }) as Promise<{
          request_id?: string | null;
        }>,
    );
    setBusy(false);
  };
  const doneLine = (move: Move) =>
    move.kind === 'block'
      ? t('pages.tasks.status.blockedLine', { title: clip(task.title), number: task.number })
      : t('pages.tasks.status.movedLine', {
          title: clip(task.title),
          number: task.number,
          status: statusName(move.status, locale),
        });

  const choose = async (move: Move, answers: { reason?: string; closeItems?: boolean } = {}) => {
    const plan = planMove(task, move, statuses, answers);
    if ('ask' in plan) {
      if (plan.ask === 'reason') setReasoning(move);
      else setClosing({ move, count: plan.count });
      return;
    }
    if ('refuse' in plan) return;
    await send(plan.go, doneLine(move));
  };
  const doneStatus = statuses.find((s) => s.meaning === 'done' && s.active);

  const dialogs: ReactNode = (
    <>
      <ReasonDialog
        open={!!reasoning}
        onOpenChange={(o) => !o && setReasoning(null)}
        title={
          reasoning?.kind === 'block'
            ? t('pages.tasks.status.blockTitle', { number: task.number })
            : t('pages.tasks.status.cancelTitle', { number: task.number })
        }
        body={task.title}
        words={{
          reason:
            reasoning?.kind === 'block' ? t('pages.tasks.status.blockReason') : t('pages.tasks.status.cancelReason'),
          save: reasoning?.kind === 'block' ? t('pages.tasks.status.block') : t('pages.tasks.status.cancel'),
          cancel: t('common.cancel'),
          reasonRequired: t('pages.tasks.status.reasonRequired'),
        }}
        onSave={async (reason) => {
          if (reasoning) await choose(reasoning, { reason });
          setReasoning(null);
        }}
      />
      <Confirm
        open={!!closing}
        onOpenChange={(o) => !o && setClosing(null)}
        title={t('pages.tasks.status.closeItemsTitle', { count: closing?.count ?? 0, number: task.number })}
        body={t('pages.tasks.status.closeItemsBody')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('pages.tasks.status.closeItems')}
        destructive={false}
        busy={busy}
        onConfirm={async () => {
          if (closing) await choose(closing.move, { closeItems: true });
          setClosing(null);
        }}
      />
    </>
  );
  return {
    busy,
    dialogs,
    moves: statusMoves(task, statuses),
    choose,
    markDone: doneStatus ? () => choose({ kind: 'status', status: doneStatus }) : null,
  };
}

/** The status chip and its menu of moves (the record's header, the list on a desk). */
export function StatusMenu({
  task,
  statuses,
  label,
  canEdit,
}: {
  task: Task;
  statuses: TaskStatus[];
  label: string;
  canEdit: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const move = useStatusMove(task, statuses);
  const view = statusView(task);
  const chip = (
    <StatusChip tone={STATUS_TONE[view]} className={canEdit ? 'pe-1.5' : undefined}>
      {label}
      {canEdit ? <ChevronDown className="size-3.5" aria-hidden="true" /> : null}
    </StatusChip>
  );
  if (!canEdit) return <span data-task-status={view}>{chip}</span>;
  return (
    <>
      <Menu>
        <MenuTrigger
          className="relative rounded-pill before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-focus"
          aria-label={t('pages.tasks.status.change', { status: label })}
          data-task-status={view}
          disabled={move.busy}
        >
          {chip}
        </MenuTrigger>
        <MenuContent align="start">
          {move.moves.map((m) => (
            <MenuItem
              key={m.kind === 'block' ? 'blocked' : m.status.key}
              onSelect={() => void move.choose(m)}
              data-move={m.kind === 'block' ? 'blocked' : m.status.meaning}
            >
              {m.kind === 'block' ? t('pages.tasks.blocked') : statusName(m.status, locale)}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      {move.dialogs}
    </>
  );
}

/** A status is said by the name an admin gave it, in the language on screen (V401: names editable). */
export const statusName = (s: Pick<TaskStatus, 'name_en' | 'name_ar'>, locale: string) =>
  locale === 'ar' && s.name_ar ? s.name_ar : s.name_en;

/**
 * The round tick on a list row (My day's Today block and the Tasks list): a short "Mark done?" box with Done and Cancel,
 * Done focused so Enter confirms (the owner's pop-up, OQ-60, V641); then the move, asking about open items if there are
 * any, and the Undo toast. A checklist item's own tick stays one tap.
 *
 * Landing 68 (B1): a DONE task's tick is a control too — it unticks. Before, once the toast's Undo had gone the tick
 * was a picture, and a task ticked by mistake on My day could not be put back from there. The untick asks first, then
 * the database puts the task back in the status it held before it was finished (`api.task_reopen`), with Undo. A
 * cancelled task's mark stays a picture: it carries a reason and is brought back from its own page.
 */
export function DoneTick({ task, statuses, title }: { task: Task; statuses: TaskStatus[]; title: string }) {
  const t = useTranslations();
  const words = useCommandWords();
  const move = useStatusMove(task, statuses);
  const [asking, setAsking] = useState(false);
  const [unticking, setUnticking] = useState(false);
  const [reopening, setReopening] = useState(false);
  const closed = task.meaning === 'done' || task.meaning === 'cancelled';
  const reopen = async () => {
    setReopening(true);
    await command(
      words(t('pages.tasks.reopen.done', { title: clip(task.title), number: task.number })),
      () => rpc('task_reopen', { p_id: task.id }) as Promise<{ request_id?: string | null }>,
    );
    setReopening(false);
  };
  if (task.meaning === 'done') {
    return (
      <>
        <button
          type="button"
          onClick={() => setUnticking(true)}
          disabled={reopening}
          aria-label={t('pages.tasks.reopen.label', { title })}
          aria-pressed="true"
          data-undone-tick
          className="group relative z-10 -mx-2.5 -mb-2.5 -mt-2 inline-grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
        >
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-full border border-success bg-success-soft text-success group-hover:border-border-strong group-hover:bg-raised group-hover:text-muted"
          >
            <Check className="size-3.5" />
          </span>
        </button>
        <Confirm
          open={unticking}
          onOpenChange={setUnticking}
          title={t('pages.tasks.reopen.ask')}
          body={title}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('pages.tasks.reopen.confirm')}
          destructive={false}
          focus="confirm"
          busy={reopening}
          onConfirm={() => reopen()}
        />
      </>
    );
  }
  if (!move.markDone || closed) {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-grid size-6 shrink-0 place-items-center rounded-full border border-border-strong"
      />
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        disabled={move.busy}
        aria-label={t('pages.tasks.markDone', { title })}
        data-done-tick
        className="group relative z-10 -mx-2.5 -mb-2.5 -mt-2 inline-grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-full border border-border-strong text-muted group-hover:border-success group-hover:text-success"
        >
          <Check className="size-3.5" />
        </span>
      </button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('pages.tasks.doneAsk.title')}
        body={title}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('pages.tasks.doneAsk.done')}
        destructive={false}
        focus="confirm"
        busy={move.busy}
        onConfirm={() => move.markDone?.()}
      />
      {move.dialogs}
    </>
  );
}
