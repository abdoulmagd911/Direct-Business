'use client';
import { Bookmark, Check, MoreHorizontal, Star, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { isAdmin } from './shell/nav';
import type { CommandWords } from '@/core/commands/command';
import { useSavedViews, type SavedView } from '@/core/views/useSavedViews';
import { Button } from './Button';
import { cn } from './cn';
import { Confirm } from './Confirm';
import { Dialog } from './Dialog';
import { Field } from './Field';
import { IconButton } from './IconButton';
import { Input } from './Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from './Menu';
import { Switch } from './Switch';

/**
 * Saved views across the top of a list (§3.3, V61, V78): the page's fixed views first, then each saved one (mine,
 * or shared by a colleague) as a pill; the open one is pressed. "Save view" keeps the current filters under a name
 * (shared only with Full on the page); each saved view's menu sets it as my default or removes it (soft — one Undo,
 * and Recently deleted). The bar reads api.views and re-reads after every command.
 */
export function SavedViewsBar({
  page,
  fixed,
  current,
  query,
  onOpen,
  canShare,
  onDefault,
  saveHint,
  className,
  children,
}: {
  page: string;
  /** The page's own views (All, Government …), by key. */
  fixed: { key: string; label: string }[];
  /** The open view: a fixed key or a saved view's id. */
  current: string;
  /** The filters as they stand, saved under a name. */
  query: Record<string, unknown>;
  onOpen: (view: { key: string; query?: Record<string, unknown> }) => void;
  canShare: boolean;
  /** Told once, when the views are read, of the one this person set as their default — for a page that does not open on it by its address. */
  onDefault?: (view: { key: string; query: Record<string, unknown> }) => void;
  /** One line saying what Save view keeps on this page: shown on the button's hover and in the save box. */
  saveHint?: string;
  className?: string;
  /** What stands after Save view: the list's Export. */
  children?: ReactNode;
}) {
  const me = useMaybeMe();
  const admin = !!me && isAdmin(me);
  const t = useTranslations();
  const words: CommandWords = {
    done: t('views.saved'),
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k) => t.has(k),
    failed: (k, d) => t(k, { detail: d }),
  };
  const { views, read, failed, reload, save, setDefault, remove } = useSavedViews(page, words);
  const opened = useRef(false);
  useEffect(() => {
    const d = views.find((v) => v.default);
    // the default is known only once the saved views have been read (the page's own views are there from the start)
    if (!onDefault || opened.current || !read) return;
    opened.current = true;
    if (d) onDefault({ key: d.id, query: d.query });
  }, [views, read, onDefault]);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [removing, setRemoving] = useState<SavedView | null>(null);
  // FIX-12: renaming a saved view — its name, in a dialog of its own.
  const [renaming, setRenaming] = useState<SavedView | null>(null);
  const [renameName, setRenameName] = useState('');
  // A name I already gave a view on this page (the database's rule: one name per person and page, any case) is said at
  // the box and Save waits — before, the only word was a refusal toast that vanished while the dialog stayed open.
  const nameTaken = (typed: string, except?: string) => {
    const k = typed.trim().toLowerCase();
    return !!k && views.some((v) => v.mine && v.id !== except && v.name.trim().toLowerCase() === k);
  };
  const takenWord = t('errors.view.name_taken');
  const submitRename = async () => {
    const v = renaming;
    if (!v || !renameName.trim() || nameTaken(renameName, v.id)) return;
    const r = await save(
      { id: v.id, name: renameName.trim(), query: v.query, shared: v.shared, version: v.version },
      t('views.renamed', { name: renameName.trim() }),
    );
    if (r) {
      setRenaming(null);
      setRenameName('');
    }
  };
  const pill = (active: boolean) =>
    cn(
      'inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-sm font-medium leading-[18px] transition-colors duration-[var(--dur-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 max-sm:h-11',
      active
        ? 'border-sel bg-sel text-on-sel'
        : 'border-border-strong bg-raised text-text hover:bg-surface active:bg-pressed',
    );
  const submit = async () => {
    if (nameTaken(name)) return;
    const r = await save({ name: name.trim(), query, shared });
    if (r) {
      setSaving(false);
      setName('');
      setShared(false);
      if (r.id) onOpen({ key: r.id, query });
    }
  };
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role="group"
      aria-label={t('views.label')}
      data-saved-views
    >
      {fixed.map((f) => (
        <button
          key={f.key}
          type="button"
          aria-pressed={current === f.key}
          onClick={() => onOpen({ key: f.key })}
          className={pill(current === f.key)}
          data-view={f.key}
        >
          {f.label}
        </button>
      ))}
      {views.map((v) => (
        <span key={v.id} className="inline-flex items-center" data-saved-view={v.id}>
          <button
            type="button"
            aria-pressed={current === v.id}
            onClick={() => onOpen({ key: v.id, query: v.query })}
            className={cn(pill(current === v.id), 'pe-2')}
          >
            {v.default ? (
              <>
                <Star className="size-3.5 fill-current" aria-hidden="true" data-view-default-mark />
                <span className="sr-only">{t('views.default')}</span>
              </>
            ) : null}
            {/* FIX-12: a shared view carries its marker — a built-in is shared with everyone by design, so it has none. */}
            {v.shared && !v.builtIn ? (
              <>
                <Users className="size-3.5" aria-hidden="true" data-view-shared-mark />
                <span className="sr-only">{t('views.shared')}</span>
              </>
            ) : null}
            {v.name}
          </button>
          {/* a built-in view comes with the page, so it has no menu: nobody removes it or sets it as a default */}
          {v.builtIn ? null : (
            <Menu>
              <MenuTrigger asChild>
                <IconButton
                  label={t('views.menu', { name: v.name })}
                  icon={<MoreHorizontal />}
                  size="sm"
                  data-view-menu
                />
              </MenuTrigger>
              <MenuContent>
                {!v.default ? (
                  <MenuItem icon={<Check />} onSelect={() => void setDefault(v.id)} data-view-default>
                    {t('views.setDefault')}
                  </MenuItem>
                ) : null}
                {v.mine || admin ? (
                  <MenuItem
                    onSelect={() => {
                      setRenaming(v);
                      setRenameName(v.name);
                    }}
                    data-view-rename
                  >
                    {t('views.rename')}
                  </MenuItem>
                ) : null}
                {v.mine || admin ? (
                  <MenuItem onSelect={() => setRemoving(v)} data-view-remove>
                    {t('common.remove')}
                  </MenuItem>
                ) : null}
              </MenuContent>
            </Menu>
          )}
        </span>
      ))}
      {failed ? (
        // A failed read is said, never drawn as "no saved views" (the old app's lesson).
        <Button size="sm" variant="ghost" onClick={() => void reload()} data-views-failed>
          {t('state.failed', { what: t('views.label') })} · {t('common.tryAgain')}
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => setSaving(true)} title={saveHint} data-view-save>
        <Bookmark className="size-4" aria-hidden="true" />
        {t('views.save')}
      </Button>
      {children}
      <Dialog
        open={saving}
        onOpenChange={setSaving}
        title={t('views.saveTitle')}
        size="sm"
        closeLabel={t('common.close')}
        dirty={name !== ''}
        footer={
          <>
            <Button onClick={() => setSaving(false)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!name.trim() || nameTaken(name)}
              onClick={() => void submit()}
              data-view-save-confirm
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {saveHint ? <p className="text-sm text-muted">{saveHint}</p> : null}
          <Field label={t('views.name')} error={nameTaken(name) ? takenWord : undefined}>
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}
          </Field>
          {canShare ? <Switch checked={shared} onCheckedChange={setShared} label={t('views.shared')} /> : null}
        </div>
      </Dialog>
      <Dialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title={t('views.renameTitle', { name: renaming?.name ?? '' })}
        size="sm"
        closeLabel={t('common.close')}
        dirty={renameName !== (renaming?.name ?? '')}
        footer={
          <>
            <Button onClick={() => setRenaming(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!renameName.trim() || nameTaken(renameName, renaming?.id)}
              onClick={() => void submitRename()}
              data-view-rename-confirm
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label={t('views.name')} error={nameTaken(renameName, renaming?.id) ? takenWord : undefined}>
            {(p) => <Input {...p} value={renameName} onChange={(e) => setRenameName(e.target.value)} autoFocus />}
          </Field>
        </div>
      </Dialog>
      <Confirm
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t('confirm.title', { item: removing?.name ?? '' })}
        body={t('confirm.body', { item: removing?.name ?? '' })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.remove')}
        onConfirm={async () => {
          const v = removing!;
          setRemoving(null);
          await remove([v.id], t('views.removed', { name: v.name }));
          if (current === v.id) onOpen({ key: fixed[0]?.key ?? '' });
        }}
      />
    </div>
  );
}
