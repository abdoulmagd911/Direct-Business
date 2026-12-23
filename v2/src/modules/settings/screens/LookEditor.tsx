'use client';
import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { DEFAULT_THEMES, THEMES, type Theme } from '@/core/prefs';
import {
  ACCENT_COLOR,
  MAY_CHANGE,
  accentProblem,
  offered,
  type Accent,
  type Look,
  type MayChange,
} from '@/core/prefs/look';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';

const MOST = 24;

/** What is wrong with one accent, as a key of `settings.look.problem`, or null. The database holds the same rules. */
export function rowProblem(a: Accent, all: readonly Accent[]): string | null {
  if (!a.name_en.trim() || !a.name_ar.trim()) return 'no_name';
  if (all.some((x) => x !== a && x.name_en.trim() === a.name_en.trim())) return 'twice';
  return accentProblem(a.color);
}

/**
 * Settings → Look (Landing 80, board 56; V674, V675): the accents (added, renamed, recoloured, put in order, hidden,
 * removed), the modes offered, what new people start with and what each person may change. One Save with Undo. A colour
 * that could not be read on a button or as words, in Light or in Dark, says so under its row and cannot be saved. What
 * new people start with is locked: it is changed first, then hidden or removed.
 */
export function LookEditor({ look, defaultMode, canEdit }: { look: Look; defaultMode: Theme; canEdit: boolean }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const [draft, setDraft] = useState(look);
  const [mode, setMode] = useState(defaultMode);
  const [busy, setBusy] = useState(false);
  // the saved look changed (a Save, an Undo, another admin): the boxes start again from it
  const saved = JSON.stringify([look, defaultMode]);
  const [seen, setSeen] = useState(saved);
  const reset = () => {
    setDraft(look);
    setMode(defaultMode);
  };
  if (seen !== saved) {
    setSeen(saved);
    reset();
  }
  const accents = draft.accents;
  const change = (i: number, part: Partial<Accent>) =>
    setDraft({ ...draft, accents: accents.map((a, j) => (j === i ? { ...a, ...part } : a)) });
  const swap = (i: number, j: number) =>
    setDraft({ ...draft, accents: accents.map((a, k) => (k === i ? accents[j]! : k === j ? accents[i]! : a)) });
  const add = () =>
    setDraft({
      ...draft,
      accents: [
        ...accents,
        {
          key: `a${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          name_en: '',
          name_ar: '',
          color: accents.find((a) => a.key === draft.default_accent)?.color ?? '',
          shown: true,
        },
      ],
    });
  const nameOf = (a: Accent) => (locale === 'ar' ? a.name_ar : a.name_en) || t('settings.look.newAccent');
  const problems = accents.map((a) => rowProblem(a, accents));
  const dirty = JSON.stringify([draft, mode]) !== saved;
  const save = async () => {
    setBusy(true);
    await run(
      {
        done: t('settings.look.saved'),
        undo: t('common.undo'),
        undone: t('activity.undone'),
        has: (k: string) => t.has(k),
        failed: (k: string, d: string) => t(k, { detail: d }),
      },
      () =>
        rpc('look_save', {
          p_look: {
            ...draft,
            accents: accents.map((a) => ({ ...a, name_en: a.name_en.trim(), name_ar: a.name_ar.trim() })),
          } as never,
          p_default_mode: mode,
          p_reason: t('settings.look.reason'),
        }) as Promise<{ request_id?: string | null } | null>,
    );
    setBusy(false);
  };
  return (
    <div data-wide className="flex flex-col gap-5" data-look-editor>
      <fieldset disabled={!canEdit} className="grid min-w-0 items-start gap-5 min-[1500px]:grid-cols-[3fr_2fr]">
        <section className="min-w-0 rounded-lg border border-border bg-raised p-5 shadow-1 max-sm:p-4">
          <header className="mb-3 flex items-center gap-2">
            <h2 className="flex-1 text-lg font-semibold text-strong">
              {t('settings.look.accents')} <span className="text-sm font-normal text-muted">{accents.length}</span>
            </h2>
            <Button size="sm" className="max-sm:h-11" onClick={add} disabled={accents.length >= MOST} data-accent-add>
              <Plus aria-hidden="true" />
              {t('settings.look.add')}
            </Button>
          </header>
          <ul className="divide-y divide-border rounded-md border border-border">
            {accents.map((a, i) => {
              const inUse = a.key === draft.default_accent;
              const bad = problems[i];
              const said = `accent-problem-${a.key}`;
              return (
                <li key={a.key} className="flex flex-col gap-1.5 p-2.5" data-accent-row={a.key}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={a.name_en}
                      maxLength={30}
                      dir="ltr"
                      aria-label={t('settings.look.nameEn')}
                      placeholder={t('settings.look.nameEn')}
                      onChange={(e) => change(i, { name_en: e.target.value })}
                      className="min-w-28 flex-1 basis-28"
                      data-accent-name-en
                    />
                    <Input
                      value={a.name_ar}
                      maxLength={30}
                      dir="rtl"
                      aria-label={t('settings.look.nameAr')}
                      placeholder={t('settings.look.nameAr')}
                      onChange={(e) => change(i, { name_ar: e.target.value })}
                      className="min-w-28 flex-1 basis-28"
                      data-accent-name-ar
                    />
                    <input
                      type="color"
                      value={ACCENT_COLOR.test(a.color) ? a.color.toLowerCase() : undefined}
                      onChange={(e) => change(i, { color: e.target.value.toUpperCase() })}
                      aria-label={t('settings.look.pick', { name: nameOf(a) })}
                      className="size-10 shrink-0 cursor-pointer rounded-pill border border-border-strong bg-raised p-1 max-sm:size-11 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-pill [&::-webkit-color-swatch]:border-0"
                    />
                    <Input
                      value={a.color}
                      maxLength={7}
                      dir="ltr"
                      aria-label={t('settings.look.colour', { name: nameOf(a) })}
                      aria-invalid={bad ? true : undefined}
                      aria-describedby={bad ? said : undefined}
                      onChange={(e) => change(i, { color: e.target.value.trim().toUpperCase() })}
                      className="w-28 flex-none font-data"
                      data-accent-colour
                    />
                    <span className="ms-auto flex items-center gap-1">
                      <Switch
                        checked={a.shown}
                        disabled={inUse}
                        onCheckedChange={(shown) => change(i, { shown })}
                        label={t('settings.look.show', { name: nameOf(a) })}
                      />
                      <IconButton
                        size="sm"
                        label={t('settings.look.up', { name: nameOf(a) })}
                        icon={<ArrowUp aria-hidden="true" />}
                        disabled={i === 0}
                        onClick={() => swap(i, i - 1)}
                      />
                      <IconButton
                        size="sm"
                        label={t('settings.look.down', { name: nameOf(a) })}
                        icon={<ArrowDown aria-hidden="true" />}
                        disabled={i === accents.length - 1}
                        onClick={() => swap(i, i + 1)}
                      />
                      <IconButton
                        size="sm"
                        label={t(inUse ? 'settings.look.locked' : 'settings.look.remove', { name: nameOf(a) })}
                        icon={inUse ? <Lock aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                        disabled={inUse}
                        onClick={() => setDraft({ ...draft, accents: accents.filter((_, j) => j !== i) })}
                        data-accent-remove
                      />
                    </span>
                  </div>
                  {bad ? (
                    <p id={said} className="text-sm text-danger" data-accent-problem={bad}>
                      {t(`settings.look.problem.${bad}`)}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
        <section className="flex min-w-0 flex-col gap-5 rounded-lg border border-border bg-raised p-5 shadow-1 max-sm:p-4">
          <div className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-strong">
              {t('settings.look.modes')} <span className="text-sm font-normal text-muted">{draft.modes.length}</span>
            </h2>
            <ul className="divide-y divide-border rounded-md border border-border">
              {THEMES.map((m) => (
                <li key={m} className="flex min-h-12 items-center justify-between gap-3 px-3.5" data-mode-row={m}>
                  <span className="font-medium text-strong">{t(`theme.${m}`)}</span>
                  <Switch
                    checked={draft.modes.includes(m)}
                    disabled={m === mode}
                    onCheckedChange={(on) =>
                      setDraft({ ...draft, modes: THEMES.filter((x) => (x === m ? on : draft.modes.includes(x))) })
                    }
                    label={t('settings.look.show', { name: t(`theme.${m}`) })}
                  />
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('settings.look.defaultMode')}>
              {(p) => (
                <Select
                  {...p}
                  value={mode}
                  onValueChange={(v) => setMode(v as Theme)}
                  options={DEFAULT_THEMES.filter((m) => draft.modes.includes(m)).map((m) => ({
                    value: m,
                    label: t(`theme.${m}`),
                  }))}
                />
              )}
            </Field>
            <Field label={t('settings.look.defaultAccent')}>
              {(p) => (
                <Select
                  {...p}
                  value={draft.default_accent}
                  onValueChange={(v) => setDraft({ ...draft, default_accent: v })}
                  options={offered(draft).map((a) => ({ value: a.key, label: nameOf(a) }))}
                />
              )}
            </Field>
            <Field label={t('settings.look.mayChange')}>
              {(p) => (
                <Select
                  {...p}
                  value={draft.may_change}
                  onValueChange={(v) => setDraft({ ...draft, may_change: v as MayChange })}
                  options={MAY_CHANGE.map((m) => ({ value: m, label: t(`settings.values.app.look.may_change.${m}`) }))}
                />
              )}
            </Field>
          </div>
        </section>
      </fieldset>
      {canEdit ? (
        <div className="flex justify-end gap-2">
          <Button disabled={!dirty || busy} onClick={reset} data-look-reset>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!dirty || problems.some(Boolean)}
            loading={busy}
            onClick={() => void save()}
            data-look-save
          >
            {t('settings.look.save')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
