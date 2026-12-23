'use client';
import { ChevronDown, ChevronUp, GripVertical, Lock, Plus, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type PointerEvent, type ReactNode } from 'react';
import { CountBadge } from '@/modules/tasks/screens/TaskBits';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Switch } from '@/ui/Switch';
import { moved, named } from '../board';

// What the Edit board and Edit projects forms are made of: the switch between the two languages of a name, a list of
// named rows, and a list field's choices.
export type Lang = 'en' | 'ar';

/** Names are kept in both languages: this says which one is being written. */
export function NamesIn({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  const t = useTranslations('pages.pipeline.edit');
  return (
    <div className="flex gap-1 self-start rounded-pill bg-surface p-1" role="group" aria-label={t('namesIn')}>
      {(['en', 'ar'] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => onLang(l)}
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
  );
}

type Row = { ref: string; id?: string; name_en: string; name_ar: string; shown: boolean };

/** A list of named rows: write the name, show or hide, move (the grip, or up and down), remove — or why it cannot be. */
export function Rows<T extends Row>({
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
                <span className="w-24 shrink-0 ps-2 text-sm text-muted max-sm:flex-1">{note(r)}</span>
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

export type Option = { key?: string; en: string; ar: string };
/** The choices of a list field an admin added. */
export function Options({
  options,
  lang,
  onOptions,
}: {
  options: Option[];
  lang: Lang;
  onOptions: (o: Option[]) => void;
}) {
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
