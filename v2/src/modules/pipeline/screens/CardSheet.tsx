'use client';
import { ArrowRight, ListChecks, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { onRefetch } from '@/core/commands/refetch';
import { DbError } from '@/core/db/errors';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatMoney } from '@/core/i18n/format';
import type { PartnerRef } from '@/modules/my-day/types';
import { avatarOf, nameOf, type OrgPerson } from '@/modules/org/types';
import { CountBadge } from '@/modules/tasks/screens/TaskBits';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';
import { FilesSection, type FileKindOption, type RecordFile } from '@/ui/record/FilesSection';
import { historyRows, type HistoryRow, type RecordChange } from '@/ui/record/history';
import { Select } from '@/ui/Select';
import { SideSheet } from '@/ui/SideSheet';
import { cardChanges, fieldValue, named } from '../board';
import type { BoardField, Card, CardDetail, Screen, Stage } from '../types';
import { CardField } from './CardFields';
import { partnerName, useAct } from './words';

export type SheetCard = { card: Card } | { add: Stage };
type Rest = { tasks: CardDetail['tasks']; files: RecordFile[]; history: HistoryRow[] };

const refOf = (c: Card): PartnerRef => ({
  id: c.partner_id,
  number: '',
  trade_name_en: c.partner_en,
  trade_name_ar: c.partner_ar,
});

/**
 * A card, opened over the board (boards 28 and 31): its fields, its stage, its tasks, files and activity; Save writes
 * only what was changed. The same form adds a card. A stage is a move, so it goes through the board's one move and is
 * saved at once, with its Undo.
 */
export function CardSheet({
  of,
  screen,
  people,
  me,
  fileKinds,
  partnerHref,
  onClose,
  onMove,
  onEditFields,
}: {
  of: SheetCard;
  screen: Screen;
  people: OrgPerson[];
  me: string;
  fileKinds: FileKindOption[];
  /** The partner's page, for a reader who may open it. */
  partnerHref: ((id: string) => string) | null;
  onClose: () => void;
  onMove: (c: Card, to: Stage) => void;
  onEditFields?: () => void;
}) {
  const t = useTranslations('pages.pipeline.card');
  const tp = useTranslations('pages.pipeline');
  const tc = useTranslations('common');
  const tr = useTranslations('record');
  const locale = useLocale() as 'en' | 'ar';
  const act = useAct();
  const { board } = screen;
  const card = 'card' in of ? of.card : null;
  const mayEdit = !card || card.level === 'own' || card.level === 'full';
  const start = useCallback(
    (): Record<string, string> =>
      card
        ? { title: card.title, ...Object.fromEntries(board.fields.map((f) => [f.key, fieldValue(card, f)])) }
        : { title: '', owner: me },
    [card, board, me],
  );
  const [was, setWas] = useState(start);
  const [now, setNow] = useState(was);
  const [partner, setPartner] = useState<PartnerRef | null>(card ? refOf(card) : null);
  const [version, setVersion] = useState(card?.version);
  // a newer card from the server (someone moved it, or this form saved): fields not touched here follow it
  if (card && card.version !== version) {
    const next = start();
    setVersion(card.version);
    setNow(Object.fromEntries(Object.entries(next).map(([k, v]) => [k, now[k] !== was[k] ? (now[k] ?? '') : v])));
    if (now.partner === was.partner) setPartner(refOf(card));
    setWas(next);
  }
  const [stage, setStage] = useState('add' in of ? of.add.id : '');
  const [extra, setExtra] = useState({ side: 'client', type: '', reason: '' });
  const [asksReason, setAsksReason] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (key: string, v: string) => setNow((x) => ({ ...x, [key]: v }));
  const changes = cardChanges(board.fields, was, now);
  const dirty = changes === null || Object.keys(changes).length > 0 || !!extra.reason;
  const badNumber = (f: BoardField) =>
    f.kind === 'number' && cardChanges([f], {}, { title: '', [f.key]: now[f.key] ?? '' }) === null;
  const adding = !card;
  const problems: Record<string, boolean> = {
    title: !now.title?.trim(),
    partner: !partner,
    source: adding && !now.source,
    type: adding && board.base === 'partnership' && !extra.type,
    reason: asksReason && !extra.reason.trim(),
  };
  const bad = Object.values(problems).some(Boolean) || board.fields.some(badNumber);
  const say = (key: string) => (tried && problems[key] ? t('needed') : undefined);

  const save = async () => {
    setTried(true);
    if (bad || !changes) return;
    if (card && !dirty) return onClose();
    setBusy(true);
    let refused = false;
    const r = await act(card ? t('saved', { number: card.number }) : t('added'), async () => {
      try {
        return await rpc('pipeline_card_save', {
          p_board: board.key,
          // no id means a new card; it has to be said, an argument left out is another function to the database
          p_id: (card?.id ?? null) as string,
          p_values: {
            ...changes,
            ...(adding ? { title: now.title } : {}),
            ...(adding && stage && stage !== firstStage?.id
              ? { stage: board.stages.find((s) => s.id === stage)?.key }
              : {}),
            ...(adding && board.base === 'partnership' ? { side: extra.side, type: extra.type } : {}),
            ...(extra.reason.trim() ? { segment_reason: extra.reason.trim() } : {}),
          } as never,
          ...(card ? { p_version: card.version } : {}),
        });
      } catch (e) {
        // a tender for a partner that is not a government entity asks why: the box appears with the refusal
        refused = e instanceof DbError && e.key === 'tender.segment_reason_required';
        throw e;
      }
    });
    setBusy(false);
    if (refused) setAsksReason(true);
    if (r !== undefined) onClose();
  };

  // ------------------------------------------------------------------ the rest of the card, read when it opens
  const id = card?.id;
  const [rest, setRest] = useState<Rest | 'failed' | null>(null);
  const read = useCallback(async () => {
    if (!id) return;
    try {
      const [d, files, history] = await Promise.all([
        rpc('pipeline_card', { p_entity: board.entity, p_id: id }) as unknown as Promise<CardDetail>,
        rpc('files', { p_entity: board.entity, p_id: id }) as unknown as Promise<RecordFile[]>,
        rpc('record_history', { p_entity: board.entity, p_id: id }) as unknown as Promise<RecordChange[]>,
      ]);
      setRest({ tasks: d.tasks, files, history: historyRows(history, board.entity, id) });
    } catch {
      setRest('failed');
    }
  }, [id, board.entity]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the read answers later; nothing is set on the way in
    void read();
    return onRefetch(() => void read());
  }, [read]);

  const flow = board.stages.filter((s) => s.meaning !== 'lost' && s.meaning !== 'cancelled');
  const firstStage = flow.find((s) => s.meaning === 'open') ?? flow[0];
  const stages = board.stages.filter((s) => (s.shown || s.id === card?.stage_id) && (card || flow.includes(s)));
  const at = card ? card.stage_id : stage;
  const field = (f: BoardField) => (
    <CardField
      key={f.key}
      field={f}
      sources={screen.sources}
      people={people}
      value={now[f.key] ?? ''}
      onChange={(v) => set(f.key, v)}
      partner={partner}
      onPartner={(x) => {
        setPartner(x);
        set('partner', x?.id ?? '');
      }}
      // who is responsible is changed by someone who may assign; anyone adding a card may leave it theirs
      readOnly={!mayEdit || (f.key === 'owner' && !screen.can.assign)}
      required={f.key === 'owner' || f.key === 'source'}
      error={f.key in problems ? say(f.key) : tried && badNumber(f) ? t('notNumber') : undefined}
    />
  );
  const lead = board.fields.filter((f) => f.key === 'partner' || f.key === 'owner');
  const others = board.fields.filter((f) => !lead.includes(f));
  const types = screen.types.filter((x) => x.side === extra.side);

  return (
    <SideSheet
      open
      onClose={onClose}
      name="card"
      eyebrow={card?.number ?? named(board, locale)}
      title={card ? card.title : t('newTitle')}
      dirty={dirty}
      actions={
        card && partnerHref ? (
          <Link
            href={partnerHref(card.partner_id)}
            aria-label={t('openPartner', { name: partnerName(card, locale) })}
            title={t('openPartner', { name: partnerName(card, locale) })}
            className="grid size-[var(--hit)] shrink-0 place-items-center rounded-pill text-strong hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
            data-open-partner
          >
            <ArrowRight className="size-5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        ) : null
      }
      footer={
        mayEdit ? (
          <>
            <Button onClick={onClose}>{tc('cancel')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void save()} data-card-save>
              {tc('save')}
            </Button>
          </>
        ) : null
      }
    >
      <Field label={t('title')} error={say('title')}>
        {(p) => (
          <Input {...p} value={now.title ?? ''} readOnly={!mayEdit} onChange={(e) => set('title', e.target.value)} />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">{lead.map(field)}</div>
      {asksReason ? (
        <Field label={t('segmentReason')} error={say('reason')}>
          {(p) => (
            <Input {...p} value={extra.reason} onChange={(e) => setExtra({ ...extra, reason: e.target.value })} />
          )}
        </Field>
      ) : null}
      {adding && board.base === 'partnership' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('side')}>
            {(p) => (
              <Select
                {...p}
                value={extra.side}
                onValueChange={(side) => setExtra({ ...extra, side, type: '' })}
                options={(['client', 'supplier_partner'] as const).map((s) => ({ value: s, label: t(`sides.${s}`) }))}
              />
            )}
          </Field>
          <Field label={t('type')} error={say('type')}>
            {(p) => (
              <Select
                {...p}
                value={extra.type}
                onValueChange={(type) => setExtra({ ...extra, type })}
                placeholder={t('choose')}
                options={types.map((x) => ({ value: x.key, label: named(x, locale) }))}
              />
            )}
          </Field>
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium leading-[18px] text-strong">{t('stage')}</span>
        <div
          role="group"
          aria-label={t('stage')}
          className="flex flex-wrap gap-1 rounded-[24px] border border-border bg-raised p-1"
          data-card-stages
        >
          {stages.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === at}
              disabled={!mayEdit}
              onClick={() => (card ? onMove(card, s) : setStage(s.id))}
              className={cn(
                'min-h-9 flex-auto rounded-pill px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus max-sm:min-h-11',
                s.id === at ? 'bg-primary text-on-primary' : 'text-strong hover:bg-surface',
              )}
              data-stage={s.key}
            >
              {named(s, locale)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{others.map(field)}</div>

      {card ? (
        rest === 'failed' ? (
          <DataState kind="failed" what={t('rest')} onRetry={() => void read()} />
        ) : rest === null ? (
          <DataState kind="loading" what={t('rest')} />
        ) : (
          <>
            <CardTasks card={card} entity={board.entity} tasks={rest.tasks} mayEdit={mayEdit} people={people} />
            <FilesSection
              entity={board.entity}
              recordId={card.id}
              kinds={fileKinds}
              files={rest.files}
              mayWrite={mayEdit}
              onDone={() => void read()}
              title={tr('files.title')}
            />
            <section className="flex flex-col gap-2" data-card-activity>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-strong">
                {t('activity')} <CountBadge count={rest.history.length} />
              </h3>
              <ActivityTimeline
                rows={rest.history}
                initial={5}
                people={Object.fromEntries(people.map((p) => [p.id, avatarOf(p, locale)]))}
                describe={(f, v) => {
                  if (typeof v === 'number' && f.endsWith('_sar')) return tp('sar', { amount: formatMoney(v, locale) });
                  if (typeof v !== 'string') return null;
                  if (f === 'stage_id') {
                    const s = board.stages.find((x) => x.id === v);
                    return s ? named(s, locale) : null;
                  }
                  if (f === 'owner_id') {
                    const p = people.find((x) => x.id === v);
                    return p ? nameOf(p, locale) : null;
                  }
                  if (f === 'partner_id') return v === card.partner_id ? partnerName(card, locale) : null;
                  return null;
                }}
              />
            </section>
          </>
        )
      ) : null}
      {onEditFields ? (
        <Button onClick={onEditFields} icon={<Plus aria-hidden="true" />} className="self-start" data-add-field>
          {tp('edit.addField')}
        </Button>
      ) : null}
    </SideSheet>
  );
}

/** The card's tasks, each opening on Tasks, and a line to add one: what to do and by when. */
function CardTasks({
  card,
  entity,
  tasks,
  mayEdit,
  people,
}: {
  card: Card;
  entity: Screen['board']['entity'];
  tasks: CardDetail['tasks'];
  mayEdit: boolean;
  people: OrgPerson[];
}) {
  const t = useTranslations('pages.pipeline.card');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const act = useAct();
  const [title, setTitle] = useState<string | null>(null);
  const [due, setDue] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!title?.trim()) return;
    setBusy(true);
    const r = await act(t('taskAdded'), () =>
      rpc('pipeline_task_add', {
        p_entity: entity,
        p_id: card.id,
        p_values: { title: title.trim(), owner_id: card.owner_id, ...(due ? { due_on: due } : {}) },
      }),
    );
    setBusy(false);
    if (r !== undefined) {
      setTitle(null);
      setDue(undefined);
    }
  };
  const owner = (id: string | null) => {
    const p = people.find((x) => x.id === id);
    return p ? nameOf(p, locale) : undefined;
  };
  return (
    <section className="flex flex-col gap-2" data-card-tasks>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-strong">
        {t('tasks')} <CountBadge count={tasks.length} />
      </h3>
      {tasks.length ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {tasks.map((x) => (
            <li key={x.id}>
              <Link
                href={`/tasks/${x.number}`}
                title={owner(x.owner_id)}
                className="flex min-h-11 items-center gap-2 px-3 py-2 text-sm text-strong hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
              >
                <ListChecks className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className={cn('min-w-0 flex-1 [overflow-wrap:anywhere]', x.meaning === 'done' && 'text-muted')}>
                  {x.title}
                </span>
                <span className="shrink-0 font-data text-muted">
                  {x.meaning === 'done' || !x.due_on
                    ? locale === 'ar'
                      ? x.status_ar
                      : x.status_en
                    : formatDate(x.due_on, locale)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {!mayEdit ? null : title === null ? (
        <Button
          size="sm"
          className="self-start max-sm:h-11"
          icon={<Plus aria-hidden="true" />}
          onClick={() => setTitle('')}
          data-add-task
        >
          {t('addTask')}
        </Button>
      ) : (
        <div className="flex flex-col gap-3 rounded-md border border-border p-3" data-new-task>
          <Field label={t('taskTitle')}>
            {(p) => <Input {...p} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label={t('taskDue')}>
            {(p) => <DatePicker id={p.id} value={due} onChange={setDue} chips="due" testId="card-task-due" />}
          </Field>
          <div className="flex justify-end gap-2">
            <Button size="sm" className="max-sm:h-11" onClick={() => setTitle(null)}>
              {tc('cancel')}
            </Button>
            <Button
              size="sm"
              className="max-sm:h-11"
              variant="primary"
              loading={busy}
              disabled={!title.trim()}
              onClick={() => void add()}
              data-save-task
            >
              {t('addTask')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
