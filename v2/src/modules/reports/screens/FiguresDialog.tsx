'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { readNumber } from '@/core/numbers/read';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { useChanged } from '@/ui/use-changed';
import { measureName } from '../export/outline';
import { saveFigures } from '../save';
import { typedFigure, type IndicatorRow, type Report } from '../types';
import { useReportWords } from './words';

/** What was typed, as a number: "1,200.5" is one, an empty box is none, anything else is refused (undefined). */
export function numberIn(typed: string): number | null | undefined {
  if (!typed.trim()) return null;
  const s = readNumber(typed);
  return s !== null && /^-?\d{1,14}(\.\d{1,2})?$/.test(s) ? Number(s) : undefined;
}

/** The figures of the plan indicators that a person types. A KPI's own are read from its plan, Finance's from its books. */
export function FiguresDialog({
  report,
  rows,
  onClose,
}: {
  report: Report;
  rows: IndicatorRow[];
  onClose: () => void;
}) {
  const { t, locale } = useReportWords();
  const tc = useTranslations('common');
  const words = useCommandWords();
  const typed = rows.filter((r) => typedFigure(r) && !r.hidden);
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      typed.map((r) => [r.id, { target: r.target?.toString() ?? '', actual: r.actual?.toString() ?? '' }]),
    ),
  );
  const changed = useChanged('open', values);
  const [busy, setBusy] = useState(false);
  const read = typed.map((r) => ({
    id: r.id,
    target: numberIn(values[r.id]!.target),
    actual: r.source === 'typed' ? numberIn(values[r.id]!.actual) : null,
  }));
  const bad = read.some((r) => r.target === undefined || (r.target ?? 0) < 0 || r.actual === undefined);
  const save = async () => {
    setBusy(true);
    await command(
      words(t('figuresSaved')),
      () => saveFigures(report, read as { id: string; target: number | null; actual: number | null }[]),
      {
        undoDirect: true,
        after: onClose,
      },
    );
    setBusy(false);
  };
  return (
    <Dialog
      open
      dirty={changed}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={t('types.plan_indicators')}
      footer={
        <>
          <Button className="max-sm:h-11" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button
            variant="primary"
            className="max-sm:h-11"
            disabled={busy || bad || typed.length === 0}
            onClick={() => void save()}
          >
            {tc('save')}
          </Button>
        </>
      }
    >
      {typed.length === 0 ? <p className="text-muted">{t('noTyped')}</p> : null}
      <ul className="flex flex-col gap-4">
        {typed.map((r) => {
          const name = measureName(r, locale, t);
          return (
            <li key={r.id} className="grid grid-cols-2 items-end gap-3" data-edit-figure={r.source}>
              <p className="col-span-2 font-semibold text-strong">
                {name}
                {r.percent ? ' (%)' : ''}
              </p>
              {(r.source === 'typed' ? (['target', 'actual'] as const) : (['target'] as const)).map((k) => {
                const n = numberIn(values[r.id]![k]);
                return (
                  <Field
                    key={k}
                    label={t(`cols.${k}`)}
                    error={n === undefined || (k === 'target' && (n ?? 0) < 0) ? t('notNumber') : undefined}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        dir="ltr"
                        value={values[r.id]![k]}
                        onChange={(e) => setValues((v) => ({ ...v, [r.id]: { ...v[r.id]!, [k]: e.target.value } }))}
                      />
                    )}
                  </Field>
                );
              })}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
