'use client';
import { ChevronDown, ChevronUp, GripVertical, Lock, Plus, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type PointerEvent, type ReactNode } from 'react';
import { rpc } from '@/core/db/rpc';
import { CountBadge } from '@/modules/tasks/screens/TaskBits';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { Select } from '@/ui/Select';
import { SideSheet } from '@/ui/SideSheet';
import { Switch } from '@/ui/Switch';
import { boardForm, boardProblem, boardWrites, isLost, moved, named, stageHeld, type BoardForm } from '../board';
import type { Board, FieldKind } from '../types';
import { useAct } from './words';

const KINDS: FieldKind[] = ['text', 'number', 'date', 'person', 'list', 'link'];
type Lang = 'en' | 'ar';

/**
 * Edit board (boards 30 and 32): everything the board is made of, by clicks — its name, its stages (added, renamed,
 * ordered, hidden, removed), what the funnel shows and counts, and its card fields. One Save, one Undo. Names are kept
 * in both languages: the switch at the top says which one is being written.
 */
export function EditBoard({ board, onClose, onGone }: { board: Board; onClose: () => void; onGone: () => void }) {
  const t = useTranslations('pages.pipeline.edit');
  const tc = useTranslations('common');
  const locale = useLocale() as Lang;
  const act = useAct();
  const [f, setF] = useState<BoardForm>(() => boardForm(board));
  const [first] = useState(f);
  const [lang, setLang] = useState<Lang>(locale);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [fresh, setFresh] = useState(0);
  const key = lang === 'ar' ? 'name_ar' : 'name_en';
  const other = lang === 'ar' ? 'name_en' : 'name_ar';
  const problem = boardProblem(f, board.base);
  const patch = (p: Partial<BoardForm>) => setF((x) => ({ ...x, ...p }));
  const ref = () => {
    setFresh(fresh + 1);
    return `new-${fresh + 1}`;
  };
  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    const r = await act(t('saved', { name: named(f, locale) }), () =>
      rpc('pipeline_board_save', {
        p_board: board.key,
        p_values: boardWrites(f, board.base) as never,
        p_version: board.version,
      }),
    );
    setBusy(false);
    if (r !== undefined) onClose();
  };
  const remove = async () => {
    const r = await act(t('removed', { name: named(board, locale) }), () =>
      rpc('pipeline_board_remove', { p_board: board.key }),
    );
    if (r !== undefined) onGone();
  };
  const cards = board.stages.reduce((n, s) => n + s.cards, 0);

  return (
    <SideSheet
      open
      wide
      onClose={onClose}
      name="board"
      title={t('title')}
      dirty={f !== first}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-board-save>
            {tc('save')}
          </Button>
        </>
      }
    >
      <div className="flex gap-1 self-start rounded-pill bg-surface p-1" role="group" aria-label={t('namesIn')}>
        {(['en', 'ar'] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            className={cn(
              'min-h-8 rounded-pill px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus max-sm:min-h-11',
              lang === l ? 'bg-raised font-semibold text-strong shadow-tab' : 'text-muted hover:text-strong',
            )}
            lang={l}
            data-names-in={l}
          >
            {t(`languages.${l}`)}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field label={t('boardName')} error={tried && problem === 'name' ? t('problems.name') : undefined}>
          {(p) => (
            <Input
              {...p}
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              value={f[key]}
              placeholder={f[other]}
              onChange={(e) => patch({ [key]: e.target.value })}
            />
          )}
        </Field>
        {board.base === 'deal' ? (
          <Field label={t('prefix')} error={tried && problem === 'prefix' ? t('problems.prefix') : undefined}>
            {(p) => (
              <Input {...p} mono dir="ltr" value={f.prefix} onChange={(e) => patch({ prefix: e.target.value })} />
            )}
          </Field>
        ) : null}
      </div>

      <Rows
        title={t('stages')}
        rows={f.stages}
        onRows={(stages) => patch({ stages })}
        lang={lang}
        missing={tried && problem === 'stage_name' ? t('problems.name') : null}
        problem={tried && problem === 'no_stage' ? t('problems.no_stage') : null}
        add={
          <Button
            size="sm"
            className="max-sm:h-11"
            icon={<Plus aria-hidden="true" />}
            onClick={() =>
              patch({
                // before the stages a card ends in, where a new step belongs
                stages: insertStage(f, {
                  ref: ref(),
                  name_en: '',
                  name_ar: '',
                  shown: true,
                  cards: 0,
                  meaning: 'open',
                }),
              })
            }
            data-add-stage
          >
            {t('addStage')}
          </Button>
        }
        note={(s) => (s.id ? t('cards', { count: s.cards }) : t('new'))}
        held={(s) => {
          const why = stageHeld(s);
          return why ? t(`held.${why}`) : null;
        }}
        name="stage"
      />

      <section className="flex flex-col gap-3">
        <h3 className="text-base font-semibold text-strong">{t('funnel')}</h3>
        <div className="divide-y divide-border rounded-lg border border-border">
          {(['funnel_count', 'funnel_value', 'funnel_conversion'] as const).map((k) => (
            <div key={k} className="flex min-h-12 items-center gap-3 px-4">
              <span className="flex-1 text-base text-strong">{t(k)}</span>
              <Switch checked={f[k]} onCheckedChange={(v) => patch({ [k]: v })} label={t(k)} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('valueFrom')} className="min-w-0">
            {(p) => (
              <Select
                {...p}
                value={f.value_field}
                onValueChange={(value_field) => patch({ value_field })}
                options={f.fields
                  .filter((x) => x.kind === 'number' && named(x, lang))
                  .map((x) => ({ value: x.ref, label: named(x, lang) }))}
              />
            )}
          </Field>
          <Field label={t('wonStage')} className="min-w-0">
            {(p) => (
              <Select
                {...p}
                value={f.won_stage}
                onValueChange={(won_stage) => patch({ won_stage })}
                options={f.stages
                  .filter((s) => !isLost(s) && named(s, lang))
                  .map((s) => ({ value: s.ref, label: named(s, lang) }))}
              />
            )}
          </Field>
        </div>
      </section>

      <Rows
        title={t('fields')}
        rows={f.fields}
        onRows={(fields) =>
          // the value comes from a field that is still there
          patch({ fields, ...(fields.some((x) => x.ref === f.value_field) ? {} : { value_field: 'value' }) })
        }
        lang={lang}
        missing={tried && problem === 'field_name' ? t('problems.name') : null}
        problem={tried && problem === 'options' ? t('problems.options') : null}
        add={
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" className="max-sm:h-11" icon={<Plus aria-hidden="true" />} data-new-field>
                {t('addField')}
              </Button>
            </MenuTrigger>
            <MenuContent>
              {KINDS.map((kind) => (
                <MenuItem
                  key={kind}
                  className="max-sm:h-11"
                  onSelect={() =>
                    patch({
                      fields: [
                        ...f.fields,
                        { ref: ref(), name_en: '', name_ar: '', kind, built_in: false, shown: true, options: [] },
                      ],
                    })
                  }
                  data-field-kind={kind}
                >
                  {t(`kinds.${kind}`)}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        }
        note={(x) => t(`kinds.${x.kind}`)}
        held={(x) => (x.built_in ? t('held.field') : null)}
        under={(x, set) =>
          x.kind === 'list' && !x.built_in ? (
            <Options options={x.options} lang={lang} onOptions={(options) => set({ ...x, options })} />
          ) : null
        }
        name="field"
      />
      {board.base === 'deal' ? (
        <Button
          variant="danger"
          className="self-start"
          disabled={cards > 0}
          title={cards > 0 ? t('held.board') : undefined}
          icon={<Trash2 aria-hidden="true" />}
          onClick={() => setRemoving(true)}
          data-remove-board
        >
          {t('removeBoard')}
        </Button>
      ) : null}
      <Confirm
        open={removing}
        onOpenChange={setRemoving}
        title={t('removeTitle', { name: named(board, locale) })}
        confirmLabel={t('removeBoard')}
        cancelLabel={tc('cancel')}
        onConfirm={remove}
      />
    </SideSheet>
  );
}

function insertStage(f: BoardForm, s: BoardForm['stages'][number]) {
  const end = f.stages.findIndex((x) => x.meaning !== 'open' && (x.meaning === 'won' || isLost(x)));
  const at = end < 0 ? f.stages.length : end;
  return [...f.stages.slice(0, at), s, ...f.stages.slice(at)];
}

type Row = { ref: string; id?: string; name_en: string; name_ar: string; shown: boolean };

/** A list of named rows: write the name, show or hide, move (the grip, or up and down), remove — or why it cannot be. */
function Rows<T extends Row>({
  title,
  rows,
  onRows,
  lang,
  add,
  note,
  held,
  under,
  missing,
  problem,
  name,
}: {
  title: string;
  rows: T[];
  onRows: (rows: T[]) => void;
  lang: Lang;
  add: ReactNode;
  note: (row: T) => string;
  held: (row: T) => string | null;
  under?: (row: T, set: (row: T) => void) => ReactNode;
  /** Said under a row with no name, once Save was pressed. */
  missing: string | null;
  problem: string | null;
  name: string;
}) {
  const t = useTranslations('pages.pipeline.edit');
  const [carried, setCarried] = useState<string | null>(null);
  const key = lang === 'ar' ? 'name_ar' : 'name_en';
  const other = lang === 'ar' ? 'name_en' : 'name_ar';
  const set = (i: number, row: T) => onRows(rows.map((r, j) => (j === i ? row : r)));
  // the grip: the row goes where the pointer is, one place at a time
  const over = (e: PointerEvent<HTMLElement>) => {
    if (!carried) return;
    const list = e.currentTarget.closest('ul');
    const at = Array.from(list?.children ?? []).findIndex((li) => {
      const b = li.getBoundingClientRect();
      return e.clientY >= b.top && e.clientY < b.bottom;
    });
    const from = rows.findIndex((r) => r.ref === carried);
    if (at >= 0 && at !== from) onRows(moved(rows, from, at));
  };
  return (
    <section className="flex flex-col gap-3" data-edit-rows={name}>
      <header className="flex items-center gap-2">
        <h3 className="text-base font-semibold text-strong">{title}</h3>
        <CountBadge count={rows.length} />
        <span className="ms-auto">{add}</span>
      </header>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {rows.map((r, i) => {
          const why = held(r);
          const label = named(r, lang) || t('unnamed');
          return (
            <li
              key={r.ref}
              className={cn(
                'flex flex-col gap-2 px-2 py-1.5',
                !r.id && 'bg-accent-soft',
                carried === r.ref && 'bg-surface',
              )}
              data-row={r.ref}
              data-row-name={r.name_en}
            >
              <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
                <span
                  role="img"
                  aria-label={t('grip', { name: label })}
                  className="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-muted sm:size-8"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setCarried(r.ref);
                  }}
                  onPointerMove={over}
                  onPointerUp={() => setCarried(null)}
                  onPointerCancel={() => setCarried(null)}
                >
                  <GripVertical className="size-4" aria-hidden="true" />
                </span>
                <Input
                  aria-label={t('nameOf', { what: label })}
                  aria-invalid={(missing && !named(r, lang).trim()) || undefined}
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  value={r[key]}
                  placeholder={r[other]}
                  onChange={(e) => set(i, { ...r, [key]: e.target.value })}
                  className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.5rem)]"
                />
                <span className="w-16 shrink-0 ps-2 text-sm text-muted max-sm:flex-1">{note(r)}</span>
                <Switch
                  checked={r.shown}
                  onCheckedChange={(shown) => set(i, { ...r, shown })}
                  label={t('show', { name: label })}
                />
                <IconButton
                  size="sm"
                  label={t('up', { name: label })}
                  icon={<ChevronUp />}
                  disabled={i === 0}
                  onClick={() => onRows(moved(rows, i, i - 1))}
                />
                <IconButton
                  size="sm"
                  label={t('down', { name: label })}
                  icon={<ChevronDown />}
                  disabled={i === rows.length - 1}
                  onClick={() => onRows(moved(rows, i, i + 1))}
                />
                {why ? (
                  <span
                    role="img"
                    aria-label={why}
                    title={why}
                    className="grid size-8 shrink-0 place-items-center text-muted max-sm:size-11"
                    data-held
                  >
                    <Lock className="size-4" aria-hidden="true" />
                  </span>
                ) : (
                  <IconButton
                    size="sm"
                    label={t('remove', { name: label })}
                    icon={<Trash2 />}
                    onClick={() => onRows(rows.filter((x) => x.ref !== r.ref))}
                  />
                )}
              </div>
              {missing && !named(r, lang).trim() ? (
                <p role="alert" className="ps-11 text-sm text-danger">
                  {missing}
                </p>
              ) : null}
              {under?.(r, (row) => set(i, row))}
            </li>
          );
        })}
      </ul>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

type Option = BoardForm['fields'][number]['options'][number];
/** The choices of a list field an admin added. */
function Options({ options, lang, onOptions }: { options: Option[]; lang: Lang; onOptions: (o: Option[]) => void }) {
  const t = useTranslations('pages.pipeline.edit');
  const other = lang === 'ar' ? 'en' : 'ar';
  return (
    <div className="flex flex-col gap-2 pb-1 ps-10" data-options>
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={t('option', { n: i + 1 })}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            value={o[lang]}
            placeholder={o[other]}
            onChange={(e) => onOptions(options.map((x, j) => (j === i ? { ...x, [lang]: e.target.value } : x)))}
          />
          <IconButton
            size="sm"
            label={t('remove', { name: o[lang] || o[other] || t('option', { n: i + 1 }) })}
            icon={<X />}
            onClick={() => onOptions(options.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        className="self-start max-sm:h-11"
        icon={<Plus aria-hidden="true" />}
        onClick={() => onOptions([...options, { en: '', ar: '' }])}
      >
        {t('addOption')}
      </Button>
    </div>
  );
}

/** A new board: its name and the letters its card numbers start with. It starts with the stages of Corporate deals. */
export function NewBoard({ onClose, onAdded }: { onClose: () => void; onAdded: (key: string) => void }) {
  const t = useTranslations('pages.pipeline.edit');
  const tc = useTranslations('common');
  const act = useAct();
  const [f, setF] = useState({ name_en: '', name_ar: '', prefix: '' });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const noName = !f.name_en.trim() && !f.name_ar.trim();
  const badPrefix = !/^[A-Za-z]{2,5}$/.test(f.prefix.trim());
  const save = async () => {
    setTried(true);
    if (noName || badPrefix) return;
    setBusy(true);
    const name = f.name_en.trim() || f.name_ar.trim();
    const r = await act(t('added', { name }), () =>
      rpc('pipeline_board_save', {
        p_board: null as never,
        p_values: { name_en: name, name_ar: f.name_ar.trim() || name, prefix: f.prefix.trim().toUpperCase() },
      }),
    );
    setBusy(false);
    if (r !== undefined) onAdded((r as unknown as { key: string }).key);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('newBoard')}
      size="sm"
      dirty={!noName}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-new-board-save>
            {t('newBoard')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {(['name_en', 'name_ar'] as const).map((k) => (
          <Field key={k} label={t(k)} error={tried && noName && k === 'name_en' ? t('problems.name') : undefined}>
            {(p) => (
              <Input
                {...p}
                dir={k === 'name_ar' ? 'rtl' : 'ltr'}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            )}
          </Field>
        ))}
        <Field label={t('prefix')} error={tried && badPrefix ? t('problems.prefix') : undefined}>
          {(p) => (
            <Input {...p} mono dir="ltr" value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
