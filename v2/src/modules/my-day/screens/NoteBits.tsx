'use client';
import {
  type LucideIcon,
  Bell,
  CalendarClock,
  CheckSquare,
  Globe,
  Lightbulb,
  Lock,
  StickyNote,
  UserRound,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { Checkbox } from '@/ui/Checkbox';
import { cn } from '@/ui/cn';
import { cardCount, linkRoute, noteRoute, noteTitle } from '../logic';
import { useTasksOpen } from './TaskTitle';
import { tradeName } from '@/modules/partners/types';
import type { FromNote, MyNote, NoteKind, NoteLink, Visibility } from '../types';

export const KIND_ICON: Record<NoteKind, LucideIcon> = {
  sticky: StickyNote,
  meeting: CalendarClock,
  checklist: CheckSquare,
};
/** The icon of what a note was captured as (V641). */
export const CAPTURE_ICON: Record<NonNullable<MyNote['capture_kind']>, LucideIcon> = {
  note: StickyNote,
  idea: Lightbulb,
  checklist: CheckSquare,
  reminder: Bell,
  meeting: CalendarClock,
};
const VISIBILITY_ICON: Record<Visibility, LucideIcon> = {
  private: Lock,
  team: Users,
  workspace: Globe,
  person: UserRound,
};

const chipClass =
  'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-pill border border-border px-2 text-xs font-medium text-muted [&_svg]:size-3';

/** Who sees a note: "Only me" for a private one (V454 — no admin override exists), "My team", "Everyone". */
export function VisibilityChip({ visibility }: { visibility: Visibility }) {
  const t = useTranslations();
  const Icon = VISIBILITY_ICON[visibility];
  return (
    <span className={chipClass} data-visibility={visibility}>
      <Icon aria-hidden="true" />
      {t(`pages.myDay.visibility.${visibility}`)}
    </span>
  );
}

/** A "turned into" chip: the record a note became, and a link to it where it has a page (V433 — both ways). */
export function LinkChip({ link }: { link: NoteLink }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const name = (locale === 'ar' && link.partner_name_ar) || link.partner_name_en || '';
  const type =
    link.entity === 'achievement'
      ? t('pages.myDay.turn.kinds.achievement')
      : (locale === 'ar' && link.type_ar) || link.type_en || t('pages.myDay.turn.kinds.activity');
  const label =
    link.entity === 'action_item' && link.number
      ? t('pages.myDay.note.linkActionItem', { number: link.number, text: link.text ?? '' })
      : link.entity === 'task' && link.number
        ? t('pages.myDay.note.linkTask', { number: link.number, title: link.title ?? '' })
        : link.entity === 'achievement' && link.number
          ? t('pages.myDay.note.linkAchievement', { number: link.number, title: link.title ?? '' })
          : link.entity === 'reminder' && link.remind_at
            ? t('pages.myDay.note.linkReminder', {
                when: formatDate(link.remind_at, locale, { dateStyle: 'medium', timeStyle: 'short' }),
              })
            : name
              ? t('pages.myDay.note.linkActivity', { type, name })
              : type;
  const tasksOpen = useTasksOpen();
  const to = linkRoute(link);
  const route = to?.startsWith('/tasks/') && !tasksOpen ? null : to;
  // a long title never widens the note page on a phone (K, 26 Oct): the chip is at most its row, its words cut short
  const cls = cn(chipClass, 'max-w-full border-accent/40 text-text');
  const words = <span className="min-w-0 truncate">{label}</span>;
  return route ? (
    <Link
      href={route}
      className={cn(cls, 'hover:bg-accent-soft')}
      title={label}
      data-turned-into={link.entity}
      data-link-id={link.id}
    >
      {words}
    </Link>
  ) : (
    <span className={cls} title={label} data-turned-into={link.entity} data-link-id={link.id}>
      {words}
    </span>
  );
}

/** The "from note" chip on a record made from a note; it opens the note (spec §3.3a — hidden when the reader may not see it). */
export function FromNoteChip({ note }: { note: Pick<FromNote, 'id' | 'title'> & { idea?: boolean } }) {
  const t = useTranslations();
  return (
    <Link
      href={noteRoute(note.id)}
      className={cn(chipClass, 'border-accent/40 text-text hover:bg-accent-soft')}
      data-from-note={note.id}
    >
      <StickyNote aria-hidden="true" />
      {t(note.idea ? 'pages.myDay.note.fromIdea' : 'pages.myDay.note.fromNote')}
      {/* a real space before the dot: the chip's gap is not a character, so its text read "From note· title" (item 15) */}
      {note.title ? ' ' : null}
      {note.title ? <span className="max-w-48 truncate font-normal text-muted">· {note.title}</span> : null}
    </Link>
  );
}

/** How many open rows of a checklist My day shows to tick; the rest wait on the checklist's page. */
const TICKS_SHOWN = 5;

/**
 * Finding 3 (26 Oct): my checklist's open rows on My day, each ticked where it stands. A tick saves at once, as the
 * checklist's page does, with Undo on its toast; the row then leaves the list and the count moves on. The rows and the
 * version a tick writes over are held here and moved on by each save, so a second tick right after the first builds
 * on it — before, it wrote over the page's older copy and was refused as someone else's change (or undid the first).
 */
function ChecklistTicks({ note }: { note: MyNote }) {
  const t = useTranslations();
  const words = useWords();
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState({ version: note.version, items: note.items });
  // a newer read (the refresh after a save, an Undo, an edit elsewhere) replaces what is held
  if (note.version > held.version) setHeld({ version: note.version, items: note.items });
  const open = held.items.map((x, i) => ({ ...x, i })).filter((x) => !x.done && x.text.trim());
  if (!open.length) return null;
  const tick = async (i: number) => {
    setBusy(true);
    const items = held.items.map((x, j) => (j === i ? { ...x, done: true } : x));
    const saved = await command(
      words(t('pages.myDay.note.itemDone')),
      () =>
        rpc('note_update', {
          p_id: note.id,
          p_version: held.version,
          p_values: { items } as never,
        }) as Promise<{ request_id?: string | null; version?: number }>,
    );
    if (saved?.version) setHeld({ version: saved.version, items });
    setBusy(false);
  };
  const more = open.length - TICKS_SHOWN;
  return (
    <ul className="flex flex-col" data-note-ticks>
      {open.slice(0, TICKS_SHOWN).map((x) => (
        <li key={x.i} className="flex min-w-0 items-center gap-2" data-note-tick={x.i}>
          <Checkbox
            checked={false}
            disabled={busy}
            onCheckedChange={(v) => (v ? void tick(x.i) : undefined)}
            label={x.text}
          />
          <span className="min-w-0 break-words text-sm">
            <bdi>{x.text}</bdi>
          </span>
        </li>
      ))}
      {more > 0 ? (
        <li>
          <Link href={noteRoute(note.id)} className="text-sm text-muted hover:underline" data-note-ticks-more>
            {t('pages.myDay.note.moreItems', { count: more })}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * One note in a block: its kind, line, count, organisation and chips; the whole row opens the note. On the Deferred
 * list it also says the day it comes back (the date at the end is still the day it happened).
 */
export function NoteRow({ note, author, deferred = false }: { note: MyNote; author?: string; deferred?: boolean }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const captured = note.capture_kind ?? (note.kind === 'sticky' ? 'note' : note.kind);
  const Icon = CAPTURE_ICON[captured];
  const title = noteTitle(note) || t('pages.myDay.note.untitled');
  const count = note.kind === 'checklist' ? cardCount(note) : null;
  const org = note.meeting_partner;
  return (
    <li
      className="flex items-start gap-3 min-h-[var(--list-row-min)] py-[var(--list-row-py)]"
      data-my-note={note.id}
      data-note-kind={note.kind}
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          {/* the title wraps, never cut: on a phone a cut title lost its last words with no "…" (a link there is a 44 px
              flex box, where an ellipsis does not draw), and sat lower than the row's icon and date. It stays a finger
              wide on a phone even when it is short — "Hi" (QA-584): a min-w-0 here beat the shared 44 px phone rule. */}
          <Link
            href={noteRoute(note.id)}
            className="block min-w-11 break-words font-medium hover:underline sm:min-w-0"
            data-note-open
          >
            <bdi>{title}</bdi>
          </Link>
          {count && count.total ? (
            <span className="font-data text-xs text-muted" data-note-count>
              {count.done}/{count.total}
            </span>
          ) : null}
          {author ? <span className="text-xs text-muted">{t('pages.myDay.note.by', { name: author })}</span> : null}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={chipClass} data-note-captured-as={captured}>
            {t(`pages.myDay.quick.kinds.${captured}`)}
          </span>
          <VisibilityChip visibility={note.visibility} />
          {deferred && note.carried_to ? (
            <span className={chipClass} data-note-carried-to={note.carried_to}>
              {t('pages.myDay.note.carried', {
                date: formatDate(`${note.carried_to}T12:00:00+03:00`, locale, { dateStyle: 'medium' }),
              })}
            </span>
          ) : null}
          {org ? (
            <span className={chipClass}>
              <bdi>{tradeName(org, locale)}</bdi>
            </span>
          ) : null}
          {note.kind === 'meeting' ? (
            <span className={chipClass} data-meeting-state>
              {note.finished_at
                ? t('pages.myDay.note.logged', { date: formatDate(note.finished_at, locale, { dateStyle: 'medium' }) })
                : t('pages.myDay.note.draft')}
            </span>
          ) : null}
          {note.links.length ? <span className="text-xs text-muted">{t('pages.myDay.note.turnedInto')}</span> : null}
          {note.links.map((l) => (
            <LinkChip key={`${l.entity}-${l.id}`} link={l} />
          ))}
        </span>
        {note.kind === 'checklist' && note.mine ? <ChecklistTicks note={note} /> : null}
      </div>
      <span className="shrink-0 font-data text-xs whitespace-nowrap text-muted">
        {formatDate(note.happened_on, locale, { day: 'numeric', month: 'short' })}
      </span>
    </li>
  );
}
