'use client';
import { ArrowLeftRight, Check, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import { formatDate, formatMoney } from '@/core/i18n/format';
import { avatarOf, nameOf, type OrgPerson } from '@/modules/org/types';
import { useBoardDrag } from '@/modules/tasks/screens/board-drag';
import { BOARD_CARDS, BOARD_COLUMN, BOARD_FRAME } from '@/modules/tasks/screens/TaskBoard';
import { CountBadge } from '@/modules/tasks/screens/TaskBits';
import { Avatar } from '@/ui/Avatar';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/Menu';
import { isOverdue, named, sumOf, valueOf } from '../board';
import type { Card, Screen, Stage } from '../types';
import { partnerName, useFieldWords } from './words';

type Props = {
  screen: Screen;
  cards: Card[];
  /** The stages drawn as columns, in the board's order. */
  columns: Stage[];
  /** The one column a phone shows. */
  phone: string | undefined;
  people: OrgPerson[];
  today: string;
  selected: string | null;
  onOpen: (c: Card) => void;
  onAdd: (stage: Stage) => void;
  onMove: (c: Card, to: Stage) => void;
  onRemove: (c: Card) => void;
};

const mayEdit = (c: Card) => c.level === 'own' || c.level === 'full';

/**
 * The board's columns (board 27): one per shown stage with its count and value, its cards and a place to add one. A
 * card is dragged to another column (the grip-free drag of a mouse), or moved from its menu by touch and by keyboard;
 * a phone shows one stage at a time (board 31).
 */
export function CardBoard(p: Props) {
  const { screen, cards, columns } = p;
  const t = useTranslations('pages.pipeline');
  const locale = useLocale() as 'en' | 'ar';
  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  const onDrop = useCallback((id: string, column: string) => {
    const { cards: all, columns: cols, onMove } = latest.current;
    const card = all.find((c) => c.id === id);
    const to = cols.find((s) => s.id === column);
    if (card && to) onMove(card, to);
  }, []);
  const { drag, frame, down, clickCapture } = useBoardDrag(onDrop);
  const field = screen.board.value_field;
  return (
    <div
      ref={frame}
      role="group"
      aria-label={named(screen.board, locale)}
      className={cn(BOARD_FRAME, drag && 'select-none')}
      data-pipeline-board
    >
      {columns.map((s) => {
        const rows = cards.filter((c) => c.stage_id === s.id);
        const over = drag?.over === s.id && cards.find((c) => c.id === drag.id)?.stage_id !== s.id;
        return (
          <section
            key={s.id}
            aria-label={named(s, locale)}
            className={cn(
              BOARD_COLUMN,
              // five stages stand side by side on a PC with the menu open, as board 27 draws them
              'max-sm:w-full sm:min-w-[13rem]',
              s.id !== p.phone && 'max-sm:hidden',
              drag && 'self-stretch',
              over && 'border-accent bg-accent-soft outline-2 outline-accent',
            )}
            data-board-column={s.key}
            data-board-key={s.id}
            data-count={rows.length}
          >
            <h2 className="flex shrink-0 items-center gap-2 px-1.5 py-1 text-sm font-semibold leading-5 text-strong">
              <span className="min-w-0 [overflow-wrap:anywhere]">{named(s, locale)}</span>
              <CountBadge count={rows.length} />
              <span className="ms-auto shrink-0 font-data text-xs font-medium text-muted" data-column-value>
                {formatMoney(sumOf(rows, field), locale)}
              </span>
            </h2>
            {rows.length ? (
              <ul className={BOARD_CARDS}>
                {rows.map((c) => (
                  <CardItem
                    key={c.id}
                    card={c}
                    p={p}
                    lifted={drag?.id === c.id}
                    onPointerDown={mayEdit(c) ? down({ id: c.id, label: c.title, column: s.id }) : undefined}
                    onClickCapture={clickCapture}
                  />
                ))}
              </ul>
            ) : null}
            {screen.can.add ? (
              <button
                type="button"
                onClick={() => p.onAdd(s)}
                className="flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-dashed border-muted text-sm font-medium text-text hover:bg-raised focus-visible:outline-2 focus-visible:outline-focus max-sm:min-h-11"
                data-add-card={s.key}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t('addCard')}
              </button>
            ) : null}
          </section>
        );
      })}
      {drag ? (
        <div
          className="pointer-events-none fixed z-50 max-w-[15rem] -translate-x-1/2 -translate-y-1/2 rotate-2 truncate rounded-[14px] border border-border-strong bg-raised px-3.5 py-3 text-sm font-medium text-strong shadow-2"
          // check-allow: no-physical-css — the pointer's clientX is a physical coordinate, the same in Arabic
          style={{ left: drag.x, top: drag.y }}
          aria-hidden="true"
        >
          {drag.label}
        </div>
      ) : null}
    </div>
  );
}

function CardItem({
  card: c,
  p,
  lifted,
  onPointerDown,
  onClickCapture,
}: {
  card: Card;
  p: Props;
  lifted: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onClickCapture: (e: React.MouseEvent) => void;
}) {
  const t = useTranslations('pages.pipeline');
  const locale = useLocale() as 'en' | 'ar';
  const words = useFieldWords(p.screen, p.people);
  const { board } = p.screen;
  const shows = (key: string) => board.fields.some((f) => f.key === key && f.shown);
  const owner = p.people.find((x) => x.id === c.owner_id);
  const value = valueOf(c, board.value_field);
  const late = isOverdue(c, p.today);
  // the four of the board have their own places; anything else that is shown is a line with its name
  const more = board.fields.filter(
    (f) => f.shown && !['partner', 'owner', 'due', board.value_field].includes(f.key) && words(c, f),
  );
  return (
    <li
      className={cn(
        'relative flex shrink-0 flex-col gap-1.5 rounded-[14px] border border-border bg-raised px-3 py-2.5 shadow-1',
        onPointerDown && 'sm:cursor-grab',
        lifted && 'opacity-40',
        p.selected === c.id && 'border-sel outline-2 outline-sel',
      )}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      onDragStart={(e) => e.preventDefault()}
      data-card={c.number}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          onClick={() => p.onOpen(c)}
          // the whole card opens it, and is what a mouse drags
          className="min-w-0 flex-1 py-1 text-start text-sm font-medium leading-5 text-strong [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-focus max-sm:py-3"
          data-open-card
          data-drag-surface
        >
          {c.title}
        </button>
        {mayEdit(c) ? <CardMenu card={c} p={p} /> : null}
      </div>
      {shows('partner') || shows('owner') ? (
        <div className="flex min-h-6 items-center gap-2 text-sm text-text">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {shows('partner') ? partnerName(c, locale) : null}
          </span>
          {shows('owner') && owner ? (
            <span title={nameOf(owner, locale)}>
              <Avatar person={avatarOf(owner, locale)} size="xs" ring="none" />
            </span>
          ) : null}
        </div>
      ) : null}
      {(shows(board.value_field) && value !== null) || (shows('due') && c.due) ? (
        <div className="flex flex-wrap items-center justify-between gap-x-1 text-xs">
          <span className="font-data font-medium text-strong">
            {shows(board.value_field) && value !== null ? t('sar', { amount: formatMoney(value, locale) }) : null}
          </span>
          {shows('due') && c.due ? (
            <span className={cn('whitespace-nowrap font-data text-muted', late && 'font-medium text-danger')}>
              {late ? <span className="sr-only">{t('due.overdue')} </span> : null}
              {formatDate(c.due, locale)}
            </span>
          ) : null}
        </div>
      ) : null}
      {more.map((f) => (
        <p key={f.key} className="text-sm text-text [overflow-wrap:anywhere]" data-card-field={f.key}>
          <span className="text-muted">{named(f, locale)}</span> {words(c, f)}
        </p>
      ))}
      {mayEdit(c) ? (
        <CardMenu card={c} p={p}>
          <button
            type="button"
            className="relative z-10 inline-flex h-11 items-center gap-2 self-start rounded-pill border border-border-strong bg-raised px-4 text-sm font-semibold text-strong sm:hidden"
            data-move-to
          >
            <ArrowLeftRight className="size-4" aria-hidden="true" />
            {t('moveTo')}
          </button>
        </CardMenu>
      ) : null}
    </li>
  );
}

/** Move to: every stage of the board, the hidden ones too, the card's own ticked (board 29); and Remove. */
function CardMenu({ card: c, p, children }: { card: Card; p: Props; children?: React.ReactNode }) {
  const t = useTranslations('pages.pipeline');
  const locale = useLocale();
  return (
    <Menu>
      <MenuTrigger asChild>
        {children ?? (
          <IconButton
            label={t('cardMenu', { title: c.title })}
            icon={<MoreHorizontal />}
            size="sm"
            className="z-10 -me-1.5"
            data-card-menu
          />
        )}
      </MenuTrigger>
      <MenuContent align={children ? 'start' : 'end'} className="max-h-[70dvh] overflow-y-auto">
        <MenuLabel>{t('moveTo')}</MenuLabel>
        {p.screen.board.stages.map((s) => (
          <MenuItem
            key={s.id}
            disabled={s.id === c.stage_id}
            onSelect={() => p.onMove(c, s)}
            className="max-sm:h-11"
            data-move-stage={s.key}
          >
            <span className="flex-1">{named(s, locale)}</span>
            {s.id === c.stage_id ? <Check aria-hidden="true" /> : null}
          </MenuItem>
        ))}
        {children ? null : (
          <>
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} onSelect={() => p.onRemove(c)} className="max-sm:h-11" data-remove-card>
              {t('removeCard')}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
