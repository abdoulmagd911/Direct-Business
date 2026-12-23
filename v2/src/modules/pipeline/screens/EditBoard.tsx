'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { Button } from '@/ui/Button';
import { Confirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { Select } from '@/ui/Select';
import { SideSheet } from '@/ui/SideSheet';
import { Switch } from '@/ui/Switch';
import { boardForm, boardProblem, boardWrites, isLost, named, stageHeld, type BoardForm } from '../board';
import type { Board, FieldKind } from '../types';
import { NamesIn, Options, Rows, type Lang } from './EditRows';
import { useAct } from './words';

const KINDS: FieldKind[] = ['text', 'number', 'date', 'person', 'list', 'link'];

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
      <NamesIn lang={lang} onLang={setLang} />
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
