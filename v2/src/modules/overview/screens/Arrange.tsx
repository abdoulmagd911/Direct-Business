'use client';
import { ChevronDown, ChevronUp, GripVertical, Pencil, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useState, type PointerEvent } from 'react';
import { command } from '@/core/commands/command';
import { DayBanner } from '@/modules/my-day/screens/DayBanner';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { resetLayout, saveLayout } from '../save';
import {
  changeBlock,
  dropBlock,
  hasRows,
  inOrder,
  MAX_ROWS,
  moveBlock,
  PERIODS,
  type Block,
  type BlockPeriod,
  type Layout,
} from '../types';
import { pick, useBlockName } from './words';

const addressOf = (view: string, applies: string) => {
  const [scope, role] = applies.split(':');
  return `/overview/arrange?view=${view}&scope=${scope}${role ? `&role=${role}` : ''}`;
};

/**
 * Arrange blocks (Landing 78, boards 44 and 45): what the Overview shows, in what order, how wide, how many rows, under
 * what name — for this person, or, by an admin, for a role or for everyone. Nothing is written before Save. A block is
 * moved by its arrows or dragged by its handle; its switch hides it, and a hidden block keeps its place in the list
 * below. The page gives a new arrangement a new `key`, so what is on screen is always the scope named above it.
 */
export function Arrange({ layout }: { layout: Layout }) {
  const t = useTranslations('pages.overview');
  const tc = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const words = useCommandWords();
  const nameOfBlock = useBlockName(layout.view);
  const start = inOrder(layout.blocks);
  const [blocks, setBlocks] = useState(start);
  const [editing, setEditing] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const appliesId = useId();
  const dirty = JSON.stringify(blocks) !== JSON.stringify(start);
  const home = `/overview?view=${layout.view}`;
  const applies = layout.scope === 'role' ? `role:${layout.role_id}` : layout.scope;
  const go = (to: string) => (dirty ? setLeaving(to) : router.push(to));

  const write = async (done: string, run: () => ReturnType<typeof saveLayout>, then: () => void) => {
    setBusy(true);
    await command(words(done), run, { undoDirect: true, after: then });
    setBusy(false);
  };
  const save = () =>
    dirty
      ? write(
          t('saved'),
          () => saveLayout(layout.view, layout.scope, layout.role_id, blocks),
          () => router.push(home),
        )
      : router.push(home);

  // a drag follows the finger or the mouse: the block under it gives its place
  const drag = {
    onPointerDown: (kind: string) => (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragged(kind);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!dragged) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-arrange-block]')
        ?.dataset.arrangeBlock;
      if (over && over !== dragged) setBlocks((b) => dropBlock(b, dragged, over));
    },
    onPointerUp: () => setDragged(null),
  };

  const list = (shown: boolean) => {
    const side = blocks.filter((b) => b.shown === shown);
    return (
      <ul className="grid gap-3 lg:grid-cols-2" data-arrange-list={shown ? 'shown' : 'hidden'}>
        {side.map((b, i) => {
          const name = nameOfBlock(b);
          return (
            <li
              key={b.kind}
              data-arrange-block={b.kind}
              className="flex min-w-0 items-center gap-1 rounded-lg border border-dashed border-border-strong bg-raised p-2 sm:gap-2"
            >
              <span
                aria-hidden="true"
                data-arrange-handle
                className="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing max-sm:w-8"
                onPointerDown={drag.onPointerDown(b.kind)}
                onPointerMove={drag.onPointerMove}
                onPointerUp={drag.onPointerUp}
                onPointerCancel={drag.onPointerUp}
              >
                <GripVertical className="size-5" />
              </span>
              <bdi className={cn('min-w-0 flex-1 break-words font-medium', shown ? 'text-strong' : 'text-muted')}>
                {name}
              </bdi>
              <IconButton
                size="sm"
                label={t('editBlock', { name })}
                icon={<Pencil aria-hidden="true" />}
                onClick={() => setEditing(b.kind)}
              />
              <Select
                aria-label={t('widthOf', { name })}
                className="w-28 shrink-0 max-lg:hidden"
                value={b.width}
                options={[
                  { value: 'half', label: t('half') },
                  { value: 'full', label: t('full') },
                ]}
                onValueChange={(w) => setBlocks((all) => changeBlock(all, b.kind, { width: w as Block['width'] }))}
              />
              <Switch
                label={t('show', { name })}
                checked={b.shown}
                onCheckedChange={(on) => setBlocks((all) => changeBlock(all, b.kind, { shown: on }))}
              />
              <IconButton
                size="sm"
                label={t('up', { name })}
                disabled={i === 0}
                icon={<ChevronUp aria-hidden="true" />}
                onClick={() => setBlocks((all) => moveBlock(all, b.kind, -1))}
              />
              <IconButton
                size="sm"
                label={t('down', { name })}
                disabled={i === side.length - 1}
                icon={<ChevronDown aria-hidden="true" />}
                onClick={() => setBlocks((all) => moveBlock(all, b.kind, 1))}
              />
            </li>
          );
        })}
      </ul>
    );
  };

  const hidden = blocks.filter((b) => !b.shown);
  const edited = blocks.find((b) => b.kind === editing);
  const heading = (word: string, n: number) => (
    <h2 className="flex items-center gap-2 text-xl font-semibold text-strong">
      {word}
      <StatusChip tone="neutral">
        <span className="font-data">{n}</span>
      </StatusChip>
    </h2>
  );
  const cancelAndSave = (
    <>
      <Button className="max-sm:h-11 max-sm:flex-1" onClick={() => go(home)} disabled={busy}>
        {tc('common.cancel')}
      </Button>
      <Button variant="primary" className="max-sm:h-11 max-sm:flex-1" onClick={() => void save()} disabled={busy}>
        {tc('common.save')}
      </Button>
    </>
  );
  return (
    <>
      <DayBanner eyebrow={tc('nav.overview')} heading={t('arrangeBlocks')}>
        {layout.can_team ? (
          <div className="flex flex-col gap-1.5">
            {/* check-allow: ui-no-hints — the kit's own banner tokens: a field's name, not a hint */}
            <label className="text-sm font-semibold text-banner-text" htmlFor={`${appliesId}-view`}>
              {t('view')}
            </label>
            <Select
              id={`${appliesId}-view`}
              className="w-32"
              value={layout.view}
              options={(['team', 'me'] as const).map((v) => ({ value: v, label: t(`views.${v}`) }))}
              onValueChange={(v) => go(addressOf(v, applies))}
            />
          </div>
        ) : null}
        {layout.can_share ? (
          <div className="flex flex-col gap-1.5">
            {/* check-allow: ui-no-hints — the kit's own banner tokens: a field's name, not a hint */}
            <label className="text-sm font-semibold text-banner-text" htmlFor={appliesId}>
              {t('appliesTo')}
            </label>
            <Select
              id={appliesId}
              className="w-52 max-w-full"
              value={applies}
              options={[
                { value: 'person', label: t('onlyMe') },
                { value: 'everyone', label: t('everyone') },
                ...layout.roles.map((r) => ({ value: `role:${r.id}`, label: pick(locale, r.name_en, r.name_ar) })),
              ]}
              onValueChange={(v) => go(addressOf(layout.view, v))}
            />
          </div>
        ) : null}
      </DayBanner>
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {heading(t('shown'), blocks.length - hidden.length)}
          <div className="flex items-center gap-2">
            <Button
              className="max-sm:h-11"
              disabled={busy || !layout.saved}
              onClick={() =>
                void write(
                  t('resetDone'),
                  () => resetLayout(layout.view, layout.scope, layout.role_id),
                  () => {},
                )
              }
            >
              {t('reset')}
            </Button>
            <div className="flex gap-2 max-sm:hidden">{cancelAndSave}</div>
          </div>
        </div>
        {list(true)}
      </section>
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {heading(t('hidden'), hidden.length)}
          {hidden.length > 0 ? (
            <Menu>
              <MenuTrigger asChild>
                <Button className="max-sm:h-11" icon={<Plus aria-hidden="true" />}>
                  {t('addBlock')}
                </Button>
              </MenuTrigger>
              <MenuContent>
                {hidden.map((b) => (
                  <MenuItem key={b.kind} onSelect={() => setBlocks((all) => changeBlock(all, b.kind, { shown: true }))}>
                    {nameOfBlock(b)}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          ) : null}
        </div>
        {list(false)}
      </section>
      {/* the phone's own Cancel and Save, over the foot of the page (board 45) */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex gap-3 border-t border-border bg-raised px-4 py-3 sm:hidden">
        {cancelAndSave}
      </div>
      {edited ? (
        <EditBlock
          key={edited.kind}
          block={edited}
          word={nameOfBlock({ ...edited, name_en: null, name_ar: null })}
          onClose={() => setEditing(null)}
          onSave={(change) => {
            setBlocks((all) => changeBlock(all, edited.kind, change));
            setEditing(null);
          }}
        />
      ) : null}
      <Confirm
        open={leaving !== null}
        onOpenChange={(o) => (o ? undefined : setLeaving(null))}
        title={t('leaveTitle')}
        cancelLabel={t('stay')}
        confirmLabel={t('leave')}
        onConfirm={() => {
          const to = leaving;
          setLeaving(null);
          if (to) router.push(to);
        }}
      />
    </>
  );
}

/** A block's own name, in both languages, how many rows it lists or which period it shows. An empty name is the block's own word again. */
function EditBlock({
  block,
  word,
  onClose,
  onSave,
}: {
  block: Block;
  word: string;
  onClose: () => void;
  onSave: (change: Partial<Block>) => void;
}) {
  const t = useTranslations('pages.overview');
  const tc = useTranslations('common');
  const tp = useTranslations('finance.period.total');
  const [en, setEn] = useState(block.name_en ?? '');
  const [ar, setAr] = useState(block.name_ar ?? '');
  const [rows, setRows] = useState(String(block.rows));
  const [period, setPeriod] = useState(block.period ?? null);
  const n = Number(rows);
  const rowsOk = Number.isInteger(n) && n >= 1 && n <= MAX_ROWS;
  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={word}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button
            variant="primary"
            disabled={!rowsOk}
            onClick={() => onSave({ name_en: en.trim() || null, name_ar: ar.trim() || null, rows: n, period })}
          >
            {tc('apply')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('nameEn')}>
          {(p) => <Input {...p} dir="ltr" maxLength={60} value={en} onChange={(e) => setEn(e.target.value)} />}
        </Field>
        <Field label={t('nameAr')}>
          {(p) => <Input {...p} dir="rtl" maxLength={60} value={ar} onChange={(e) => setAr(e.target.value)} />}
        </Field>
        {hasRows(block.kind) ? (
          <Field label={t('rows')} error={rowsOk ? undefined : t('rowsRange', { max: MAX_ROWS })}>
            {(p) => <Input {...p} inputMode="numeric" value={rows} onChange={(e) => setRows(e.target.value)} />}
          </Field>
        ) : null}
        {period ? (
          <Field label={t('period')}>
            {(p) => (
              <Select
                {...p}
                value={period}
                options={PERIODS.map((k) => ({ value: k, label: tp(k) }))}
                onValueChange={(v) => setPeriod(v as BlockPeriod)}
              />
            )}
          </Field>
        ) : null}
      </div>
    </Dialog>
  );
}
