'use client';
import { ChevronDown, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { rpc } from '@/core/db/rpc';
import { formatMoney, formatNumber } from '@/core/i18n/format';
import { nameOf } from '@/modules/org/types';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Field } from '@/ui/Field';
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@/ui/Menu';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { Select } from '@/ui/Select';
import {
  boardHref,
  cardsIn,
  DUES,
  isLost,
  named,
  readFilters,
  sumOf,
  VALUES,
  viewCounts,
  VIEWS,
  type Filters,
} from '../board';
import type { PipelineData } from '../load';
import type { Card } from '../types';
import { CardBoard } from './CardBoard';
import { CardSheet } from './CardSheet';
import { EditBoard, NewBoard } from './EditBoard';
import { Funnel } from './Funnel';
import { PipelineBanner } from './PipelineBanner';
import { useMove } from './useMove';
import { partnerName, useAct } from './words';

type Sheet = { kind: 'card'; id: string } | { kind: 'add'; stage: string } | { kind: 'edit' } | { kind: 'new' } | null;
const NEW = '__new';

/** The Pipeline (boards 27 to 33): one board at a time — its banner, its views and filters, its funnel and its cards. */
export function PipelineScreen({
  data,
  filters,
  card,
  today,
}: {
  data: PipelineData;
  filters: Filters;
  /** The card the address opens. */
  card: string | null;
  today: string;
}) {
  const t = useTranslations('pages.pipeline');
  const tn = useTranslations('nav');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const me = useMe();
  const act = useAct();
  const { screen, org } = data;
  const { board } = screen;
  const people = org?.people ?? [];
  const [f, setF] = useState(filters);
  const [saved, setSaved] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(card ? { kind: 'card', id: card } : null);
  const [removing, setRemoving] = useState<Card | null>(null);
  const [hidden, setHidden] = useState(false);
  const { move, dialog } = useMove(screen);

  const w = { today, large: screen.large_sar, field: board.value_field };
  const cards = cardsIn(screen.cards, f, w);
  const counts = viewCounts(screen.cards, f, w);
  const shownStages = board.stages.filter((s) => s.shown);
  const inHidden = cards.filter((c) => !shownStages.some((s) => s.id === c.stage_id));
  const columns = hidden
    ? board.stages.filter((s) => s.shown || inHidden.some((c) => c.stage_id === s.id))
    : shownStages;
  const [picked, setPicked] = useState<string | null>(null);
  const phone = columns.find((s) => s.id === picked) ?? columns[0];
  const addAt = board.stages.find((s) => s.meaning === 'open') ?? shownStages.find((s) => !isLost(s));

  // the address follows the filters and the open card, so a reload and a shared link show the same board
  const address = (next: Filters, open: Sheet) =>
    window.history.replaceState(null, '', boardHref(board.key, next, open?.kind === 'card' ? open.id : undefined));
  const filter = (next: Filters, view: string | null = null) => {
    setF(next);
    setSaved(view);
    address(next, sheet);
  };
  const open = (next: Sheet) => {
    setSheet(next);
    address(f, next);
  };
  const openView = (v: { key: string; query?: Record<string, unknown> }) => {
    if (!v.query) return filter({ ...f, view: readFilters({ view: v.key }).view });
    const next = readFilters(v.query);
    const to = typeof v.query.board === 'string' ? v.query.board : board.key;
    if (to !== board.key) return router.push(boardHref(to, next));
    filter(next, v.key);
  };

  const owners = [...new Set(screen.cards.map((c) => c.owner_id))]
    .map((id) => ({ value: id, label: ((p) => (p ? nameOf(p, locale) : id))(people.find((p) => p.id === id)) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const partners = [...new Map(screen.cards.map((c) => [c.partner_id, partnerName(c, locale)]))]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const fieldName = (key: string, fallback: string) => {
    const x = board.fields.find((y) => y.key === key);
    return x ? named(x, locale) : fallback;
  };
  const chips = [
    { key: 'owner' as const, label: fieldName('owner', ''), options: owners },
    { key: 'partner' as const, label: fieldName('partner', ''), options: partners },
    {
      key: 'value' as const,
      label: fieldName(board.value_field, ''),
      options: VALUES.filter((v) => v !== 'large' || screen.large_sar !== null).map((v) => ({
        value: v,
        label: t(`value.${v}`, { amount: formatMoney(screen.large_sar ?? 0, locale) }),
      })),
    },
    {
      key: 'due' as const,
      label: fieldName('due', ''),
      options: DUES.map((v) => ({ value: v, label: t(`due.${v}`) })),
    },
  ];
  const filtered = chips.some((c) => f[c.key]);
  const current = sheet?.kind === 'card' ? screen.cards.find((c) => c.id === sheet.id) : undefined;
  const partnerHref = ['clients', 'suppliers_partners'].some((p) => (me.levels[p] ?? 'none') !== 'none')
    ? (id: string) => `/partners/${id}`
    : null;
  const edit = screen.can.edit_board ? () => open({ kind: 'edit' }) : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-5 max-sm:gap-4" data-pipeline={board.key}>
      <PipelineBanner
        eyebrow={tn('pipeline')}
        title={named(board, locale)}
        sub={t('total', {
          count: screen.cards.length,
          amount: formatMoney(sumOf(screen.cards, board.value_field), locale),
        })}
      >
        {screen.boards.length > 1 || screen.can.edit_board ? (
          <Field label={t('board')} className="w-60 max-w-full">
            {(p) => (
              <Select
                {...p}
                value={board.key}
                onValueChange={(key) =>
                  key === NEW ? open({ kind: 'new' }) : router.push(boardHref(key, { view: 'all' }))
                }
                className="border-transparent font-semibold"
                options={[
                  ...screen.boards.map((b) => ({ value: b.key, label: named(b, locale) })),
                  ...(screen.can.edit_board ? [{ value: NEW, label: `+ ${t('edit.newBoard')}` }] : []),
                ]}
              />
            )}
          </Field>
        ) : null}
      </PipelineBanner>

      <div className="flex flex-wrap items-center gap-3">
        <SavedViewsBar
          page="pipeline"
          fixed={VIEWS.filter((v) => v !== 'large' || screen.large_sar !== null).map((v) => ({
            key: v,
            label: `${t(`views.${v}`)} ${formatNumber(counts[v], locale)}`,
          }))}
          current={saved ?? f.view}
          query={{ board: board.key, ...f }}
          onOpen={openView}
          canShare={me.levels.pipeline === 'full'}
          onDefault={(v) => {
            // a view set as the default opens on the bare page only: an address that says more is kept
            if (window.location.search === '') openView(v);
          }}
          className="min-w-0 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0"
        />
        <div className="ms-auto flex items-center gap-2 max-sm:hidden">
          {edit ? (
            <Button icon={<SlidersHorizontal aria-hidden="true" />} onClick={edit} data-edit-stages>
              {t('editStages')}
            </Button>
          ) : null}
          {screen.can.add && addAt ? (
            <Button
              variant="primary"
              icon={<Plus aria-hidden="true" />}
              onClick={() => open({ kind: 'add', stage: addAt.id })}
              data-add
            >
              {t('addCard')}
            </Button>
          ) : null}
        </div>
      </div>

      <div
        className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4"
        data-filters
      >
        {chips.map((c) => (
          <FilterMenu
            key={c.key}
            name={c.key}
            label={c.label}
            all={t('any')}
            value={f[c.key]}
            options={c.options}
            onPick={(v) => filter({ ...f, [c.key]: v } as Filters)}
          />
        ))}
        {filtered ? (
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0 max-sm:h-11"
            icon={<X aria-hidden="true" />}
            onClick={() => filter({ view: f.view })}
            data-clear-filters
          >
            {t('clear')}
          </Button>
        ) : null}
      </div>

      {data.failed.length ? <DataState kind="failed" what={t('names')} onRetry={() => router.refresh()} /> : null}
      <Funnel board={board} cards={cards} onEdit={edit} />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:hidden" data-phone-stages>
        {columns.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === phone?.id}
            onClick={() => setPicked(s.id)}
            className={cn(
              'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill border px-4 text-sm font-medium',
              s.id === phone?.id
                ? 'border-inverse bg-inverse text-on-inverse'
                : 'border-border-strong bg-raised text-strong',
            )}
            data-phone-stage={s.key}
          >
            {named(s, locale)}
            <span className="font-data">{formatNumber(cards.filter((c) => c.stage_id === s.id).length, locale)}</span>
          </button>
        ))}
      </div>
      <CardBoard
        screen={screen}
        cards={cards}
        columns={columns}
        phone={phone?.id}
        people={people}
        today={today}
        selected={current?.id ?? null}
        onOpen={(c) => open({ kind: 'card', id: c.id })}
        onAdd={(s) => open({ kind: 'add', stage: s.id })}
        onMove={move}
        onRemove={setRemoving}
      />
      {inHidden.length ? (
        <Button
          size="sm"
          variant="ghost"
          className="self-start max-sm:h-11"
          aria-pressed={hidden}
          onClick={() => setHidden(!hidden)}
          data-hidden-cards
        >
          {hidden ? t('hideHidden') : t('hidden', { count: inHidden.length })}
        </Button>
      ) : null}
      {edit ? (
        <Button
          className="w-full sm:hidden"
          size="lg"
          icon={<SlidersHorizontal aria-hidden="true" />}
          onClick={edit}
          data-edit-stages-phone
        >
          {t('editStages')}
        </Button>
      ) : null}

      {current || sheet?.kind === 'add' ? (
        <CardSheet
          key={current?.id ?? 'add'}
          of={
            current
              ? { card: current }
              : { add: board.stages.find((s) => sheet?.kind === 'add' && s.id === sheet.stage) ?? board.stages[0]! }
          }
          screen={screen}
          people={people}
          me={me.person.id}
          fileKinds={data.kinds}
          partnerHref={partnerHref}
          onClose={() => open(null)}
          onMove={move}
          onEditFields={current ? edit : undefined}
        />
      ) : null}
      {sheet?.kind === 'edit' ? (
        <EditBoard board={board} onClose={() => open(null)} onGone={() => router.push('/pipeline')} />
      ) : null}
      {sheet?.kind === 'new' ? (
        <NewBoard
          onClose={() => open(null)}
          onAdded={(key) => {
            setSheet(null);
            router.push(boardHref(key, { view: 'all' }));
          }}
        />
      ) : null}
      {dialog}
      <ReasonDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing ? t('removeTitle', { title: removing.title }) : ''}
        destructive
        words={{
          reason: t('move.reason'),
          save: t('removeCard'),
          cancel: tc('cancel'),
          reasonRequired: t('move.needed'),
        }}
        onSave={async (reason) => {
          const c = removing!;
          const r = await act(t('removed', { number: c.number }), () =>
            rpc('pipeline_remove', { p_entity: board.entity, p_ids: [c.id], p_reason: reason }),
          );
          if (r !== undefined) setRemoving(null);
        }}
      />
    </div>
  );
}

/** One filter: a pill that opens its choices (board 27), and says the one that is on. */
function FilterMenu({
  name,
  label,
  all,
  value,
  options,
  onPick,
}: {
  name: string;
  label: string;
  all: string;
  value?: string;
  options: { value: string; label: string }[];
  onPick: (v: string | undefined) => void;
}) {
  const on = options.find((o) => o.value === value);
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill border px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus max-sm:h-11',
            on ? 'border-sel bg-sel text-on-sel' : 'border-border-strong bg-raised text-text hover:bg-surface',
          )}
          data-filter={name}
        >
          {on ? `${label}: ${on.label}` : label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="max-h-[60dvh] overflow-y-auto">
        <MenuRadioGroup value={value ?? ''} onValueChange={(v) => onPick(v || undefined)}>
          <MenuRadioItem value="" className="max-sm:h-11">
            {all}
          </MenuRadioItem>
          {options.map((o) => (
            <MenuRadioItem key={o.value} value={o.value} className="max-sm:h-11">
              {o.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
