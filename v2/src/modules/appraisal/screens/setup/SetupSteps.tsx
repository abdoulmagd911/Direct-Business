'use client';
import { Eye, EyeOff, Pencil } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { useChanged } from '@/ui/use-changed';
import type { CycleStep } from '../../scoring';
import { HIDEABLE, stepProblems, type SetupCycle } from '../../setup';
import { useAct } from './SetupTree';

/**
 * The steps of one cycle (tracker row 182; V891): an admin renames a step in both languages, gives it a due date, and
 * hides or shows Draft and Acknowledged. The four others carry the scores and are always shown. Once anyone is started
 * only the dates change; once one is locked, nothing does. No step is added or removed.
 */
export function SetupSteps({ cycle, steps }: { cycle: SetupCycle; steps: CycleStep[] }) {
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const { busy, act } = useAct();
  const [form, setForm] = useState<{ step: CycleStep; en: string; ar: string; due: string | undefined } | null>(null);
  const changed = useChanged(form === null ? null : form.step.step, form);
  const [tried, setTried] = useState(false);
  const started = cycle.appraisals > 0;
  const locked = cycle.locked > 0;
  const name = (s: CycleStep) => (locale === 'ar' ? s.title_ar : s.title_en);
  const write = (step: CycleStep, values: Record<string, unknown>, done: string, after?: () => void) =>
    act(
      done,
      () => rpc('appraisal_cycle_step_save', { p_cycle: cycle.id, p_step: step.step, p_values: values as never }),
      after,
    );
  const bad = form ? stepProblems(form) : [];
  const save = async () => {
    if (!form) return;
    setTried(true);
    if (bad.length > 0) return;
    await write(
      form.step,
      {
        ...(started ? {} : { title_en: form.en.trim(), title_ar: form.ar.trim() }),
        due_on: form.due ?? null,
      },
      ts('done.saved'),
      () => setForm(null),
    );
  };

  return (
    <div className="border-t border-border" data-setup-steps={cycle.name}>
      {started ? (
        <p className="px-4 py-3 text-sm text-muted" data-setup-steps-kept={locked ? 'locked' : 'started'}>
          {ts(locked ? 'stepsLocked' : 'stepsStarted')}
        </p>
      ) : null}
      <ol aria-label={ts('stepsOf', { name: cycle.name })} className="divide-y divide-border">
        {steps.map((s, i) => (
          <li
            key={s.step}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
            data-setup-step={s.step}
          >
            <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-data text-sm text-muted">{formatNumber(i + 1, locale)}</span>
                <span
                  className={
                    s.hidden
                      ? 'text-muted [overflow-wrap:anywhere]'
                      : 'font-medium text-strong [overflow-wrap:anywhere]'
                  }
                  data-setup-step-name
                >
                  {name(s)}
                </span>
                {s.hidden ? (
                  <StatusChip tone="neutral">
                    <span data-setup-step-hidden>{ts('hidden')}</span>
                  </StatusChip>
                ) : null}
              </span>
              <span className="text-sm text-muted" data-setup-step-due={s.due_on ?? ''}>
                {s.due_on
                  ? formatDate(`${s.due_on}T12:00:00+03:00`, locale, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : ts('stepNoDay')}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {!HIDEABLE.includes(s.step) ? (
                <span className="text-sm text-muted">{ts('stepNeeded')}</span>
              ) : !started ? (
                <Button
                  size="sm"
                  className="max-sm:h-11"
                  disabled={busy}
                  onClick={() => void write(s, { hidden: !s.hidden }, ts(s.hidden ? 'done.shown' : 'done.hidden'))}
                  aria-label={`${ts(s.hidden ? 'show' : 'hide')}: ${name(s)}`}
                  data-setup-act={s.hidden ? 'show-step' : 'hide-step'}
                >
                  {s.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  {ts(s.hidden ? 'show' : 'hide')}
                </Button>
              ) : null}
              {!locked ? (
                <Button
                  size="sm"
                  className="max-sm:h-11"
                  onClick={() => {
                    setTried(false);
                    setForm({ step: s, en: s.title_en, ar: s.title_ar, due: s.due_on ?? undefined });
                  }}
                  aria-label={`${tc('edit')}: ${name(s)}`}
                  data-setup-act="edit-step"
                >
                  <Pencil aria-hidden="true" />
                  {tc('edit')}
                </Button>
              ) : null}
            </span>
          </li>
        ))}
      </ol>

      <Dialog
        open={form !== null}
        onOpenChange={(o) => {
          if (!o) setForm(null);
        }}
        title={form ? ts('editNode', { name: name(form.step) }) : ''}
        closeLabel={tc('close')}
        size="sm"
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setForm(null)}>{tc('cancel')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void save()} data-setup-save="step">
              {tc('save')}
            </Button>
          </>
        }
      >
        {form ? (
          <div className="flex flex-col gap-4">
            {!started ? (
              <>
                <Field
                  label={ts('titleEn')}
                  error={tried && bad.includes('en') ? ts('stepNameBad') : undefined}
                  required={tc('required')}
                >
                  {(p) => (
                    <Input
                      {...p}
                      dir="ltr"
                      value={form.en}
                      onChange={(e) => setForm({ ...form, en: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  label={ts('titleAr')}
                  error={tried && bad.includes('ar') ? ts('stepNameBad') : undefined}
                  required={tc('required')}
                >
                  {(p) => (
                    <Input
                      {...p}
                      dir="rtl"
                      value={form.ar}
                      onChange={(e) => setForm({ ...form, ar: e.target.value })}
                    />
                  )}
                </Field>
              </>
            ) : null}
            <Field label={ts('stepDay')} error={tried && bad.includes('due') ? ts('stepDayBad') : undefined}>
              {(p) => (
                <DatePicker
                  id={p.id}
                  chips="none"
                  value={form.due}
                  onChange={(v) => setForm({ ...form, due: v })}
                  inputProps={{ 'data-setup-step-day': '' }}
                />
              )}
            </Field>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
