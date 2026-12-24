'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { ReasonDialog } from '@/ui/ReasonDialog';
import type { PaceRow } from '../pace';
import { emptyResult, reasonNeeded, resultProblems, resultValues, type ResultForm } from '../result';

type Done = { request_id?: string | null } | null;

/**
 * One month's result of a typed KPI (Landing 62f, V573): the figure, the day it was true, whether it is Final, and a note.
 * A reason is asked for only when the change needs one. Saving and removing both offer Undo.
 */
export function TypeResult({
  row,
  name,
  month,
  today,
  onClose,
}: {
  row: PaceRow;
  name: string;
  /** The first of the month, `YYYY-MM-01`. */
  month: string;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations('pages.kpiPace.result');
  const tc = useTranslations('common');
  const tf = useTranslations('settings.form');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords();
  const held = row.result ?? null;
  const [form, setForm] = useState<ResultForm>(() => emptyResult(held, today));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const why = reasonNeeded(form, held, row.reason_needed ?? false);
  const problems = resultProblems(form, month, today, why);
  const problem = (field: keyof ResultForm) =>
    tried && problems.includes(field) ? t(`problem.${field as 'value' | 'asOf' | 'reason'}`) : undefined;
  const values = resultValues(form, held);
  const monthName = formatDate(`${month}T12:00:00+03:00`, locale, { day: undefined, month: 'long', year: 'numeric' });
  const done = () => {
    onClose();
    router.refresh();
  };
  const save = async () => {
    setTried(true);
    if (problems.length > 0) return;
    if (!values) {
      onClose();
      return;
    }
    setBusy(true);
    await command(
      words(t('saved', { name })),
      () =>
        rpc('kpi_result_save', {
          p_plan: row.plan_id,
          p_category: row.category_id,
          p_month: month,
          p_values: values as never,
          p_version: held?.version,
          p_reason: form.reason.trim() || undefined,
        }) as Promise<Done>,
      { after: done },
    );
    setBusy(false);
  };
  if (removing && held)
    return (
      <ReasonDialog
        open
        onOpenChange={(o) => {
          if (!o) setRemoving(false);
        }}
        title={t('removeTitle', { name })}
        body={t('removeBody', { month: monthName })}
        destructive
        words={{ reason: tc('reason'), save: tc('remove'), cancel: tc('cancel'), reasonRequired: tf('reasonRequired') }}
        onSave={(reason) =>
          command(
            words(t('removed', { name })),
            () =>
              rpc('kpi_result_remove', { p_id: held.id, p_version: held.version, p_reason: reason }) as Promise<Done>,
            { after: done },
          ).then(() => undefined)
        }
      />
    );
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('title', { name, month: monthName })}
      closeLabel={tc('close')}
      dirty={!!values}
      footer={
        <>
          {held ? (
            <Button variant="ghost" onClick={() => setRemoving(true)} className="me-auto" data-result-remove>
              {tc('remove')}
            </Button>
          ) : null}
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-result-save>
            {tc('save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-result-form>
        <Field
          label={t(`value.${row.unit ?? 'number'}`)}
          error={problem('value')}
          required={held ? undefined : tc('required')}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              className="font-data"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('asOf')} error={problem('asOf')}>
          {(p) => (
            <DatePicker
              id={p.id}
              value={form.asOf}
              onChange={(v) => setForm({ ...form, asOf: v })}
              min={month}
              max={today}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              chips="none"
              testId="result-as-of"
            />
          )}
        </Field>
        <label className="flex min-h-11 items-center gap-2 sm:min-h-0" data-result-final>
          <Checkbox
            checked={form.final}
            onCheckedChange={(v) => setForm({ ...form, final: v })}
            label={t('makeFinal')}
          />
          <span>{t('makeFinal')}</span>
        </label>
        <Field label={t('note')}>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={500}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          )}
        </Field>
        {why ? (
          <Field label={tc('reason')} error={problem('reason')} required={tc('required')}>
            {(p) => (
              <Textarea
                {...p}
                rows={2}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                data-result-reason
              />
            )}
          </Field>
        ) : null}
        {row.reason_needed ? <p className="text-sm text-muted">{t('issued')}</p> : null}
      </div>
    </Dialog>
  );
}
