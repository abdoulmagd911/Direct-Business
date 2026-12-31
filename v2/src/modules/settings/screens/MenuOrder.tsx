'use client';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { pageOff } from '@/core/registry/switches';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { barFor, inChosenOrder, NAV_ENTRIES, SETTINGS_ENTRY } from '@/ui/shell/nav';

/** The entries an admin puts in order: the menu's own; a page under another one goes with it (V803). */
const pagesIn = (order: readonly string[]) =>
  inChosenOrder(order)
    .filter((e) => !e.tabOf)
    .map((e) => e.page);
const labelOf = (page: string) => NAV_ENTRIES.find((e) => e.page === page)!.label;

/**
 * Settings › Modules, "Menu order" (V894, tracker row 183): one order for everyone. An entry moves one place at a time;
 * one Save, with Undo and a line in the log; "Starting order" puts back the one the app began with. The order never
 * decides who sees an entry. Settings has no arrows: it stays last. The phone bar keeps its four pages, and they say so.
 */
export function MenuOrder() {
  const t = useTranslations();
  const me = useMe();
  const saved = pagesIn(me.menu_order ?? []);
  const start = pagesIn([]);
  const [pages, setPages] = useState(saved);
  const [busy, setBusy] = useState(false);
  // the saved order changed (a Save, an Undo, another admin): the list starts again from it
  const [seen, setSeen] = useState(saved.join());
  if (seen !== saved.join()) {
    setSeen(saved.join());
    setPages(saved);
  }
  const bar = new Set(barFor(me).bar.map((e) => e.page));
  const move = (i: number, by: 1 | -1) =>
    setPages(pages.map((p, k) => (k === i ? pages[i + by]! : k === i + by ? pages[i]! : p)));
  // the pressed arrow keeps the keyboard's place when its row moves; at an end, the other arrow takes it
  const press = (el: HTMLButtonElement, i: number, by: 1 | -1) => {
    move(i, by);
    requestAnimationFrame(() => {
      const other = (by < 0 ? el.nextElementSibling : el.previousElementSibling) as HTMLElement | null;
      (el.disabled ? other : el)?.focus();
    });
  };
  const save = async () => {
    setBusy(true);
    await run(
      {
        done: t('settings.menuOrder.saved'),
        undo: t('common.undo'),
        undone: t('activity.undone'),
        has: (k: string) => t.has(k),
        failed: (k: string, d: string) => t(k, { detail: d }),
      },
      () =>
        rpc('setting_set', {
          p_key: 'app.menu_order',
          p_department: null as never,
          // the starting order is kept as "none chosen", so a page built later takes its own place in it
          p_value: (pages.join() === start.join() ? [] : pages) as never,
          p_reason: t('settings.menuOrder.reason'),
        }) as Promise<{ request_id?: string | null } | null>,
    );
    setBusy(false);
  };
  const note = (words: string) => <span className="block text-sm text-muted">{words}</span>;
  return (
    <section
      className="mt-5 rounded-lg border border-border bg-raised p-5 shadow-1 max-sm:p-4"
      aria-labelledby="menu-order"
      data-menu-order
    >
      <h2 id="menu-order" className="mb-3 text-lg font-semibold text-strong">
        {t('settings.menuOrder.title')}
      </h2>
      <ol className="divide-y divide-border">
        {pages.map((p, i) => {
          const name = t(labelOf(p));
          return (
            <li key={p} className="flex min-h-14 items-center gap-2 py-2" data-menu-entry={p}>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block text-base font-medium text-strong">{name}</span>
                {pageOff(me, p)
                  ? note(t('settings.modules.off'))
                  : bar.has(p)
                    ? note(t('settings.menuOrder.phone'))
                    : null}
              </span>
              <IconButton
                label={t('settings.menuOrder.up', { name })}
                icon={<ArrowUp aria-hidden="true" />}
                disabled={busy || i === 0}
                onClick={(e) => press(e.currentTarget, i, -1)}
              />
              <IconButton
                label={t('settings.menuOrder.down', { name })}
                icon={<ArrowDown aria-hidden="true" />}
                disabled={busy || i === pages.length - 1}
                onClick={(e) => press(e.currentTarget, i, 1)}
              />
            </li>
          );
        })}
        <li className="flex min-h-14 items-center py-2">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium text-strong">{t(SETTINGS_ENTRY.label)}</span>
            {note(t('settings.menuOrder.last'))}
          </span>
        </li>
      </ol>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          className="max-sm:h-11"
          disabled={busy || pages.join() === start.join()}
          onClick={() => setPages(start)}
        >
          {t('settings.menuOrder.reset')}
        </Button>
        <Button
          variant="primary"
          className="max-sm:h-11"
          loading={busy}
          disabled={pages.join() === saved.join()}
          onClick={() => void save()}
        >
          {t('common.save')}
        </Button>
      </div>
    </section>
  );
}
