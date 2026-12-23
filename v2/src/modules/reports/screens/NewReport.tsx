'use client';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { command } from '@/core/commands/command';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { periodName, reportName } from '../export/outline';
import { addReport } from '../save';
import { nextPeriod, nextYearStart, periodsOf, pickName, type ReportsAnswer } from '../types';
import { useReportWords } from './words';

/** A new draft: its kind, its period (one that has no report yet), its Responsible. It opens at once. */
export function NewReport({
  answer,
  people,
  today,
  onClose,
}: {
  answer: ReportsAnswer;
  people: Record<string, string>;
  today: string;
  onClose: () => void;
}) {
  const { t, locale } = useReportWords();
  const tc = useTranslations();
  const router = useRouter();
  const words = useCommandWords();
  const me = useMe();
  const kinds = answer.kinds.filter((k) => k.shown);
  const [kindId, setKindId] = useState(kinds[0]!.id);
  const [year, setYear] = useState(answer.year);
  const [picked, setPicked] = useState<string>();
  const [person, setPerson] = useState(answer.people.includes(me.person.id) ? me.person.id : answer.people[0]);
  const [busy, setBusy] = useState(false);
  const kind = kinds.find((k) => k.id === kindId)!;
  const free = periodsOf(kind, year, answer.starts).filter(
    (p) => !answer.taken.some((x) => x.kind_id === kindId && x.from === p),
  );
  const start =
    picked && free.includes(picked)
      ? picked
      : nextPeriod(free, kind.months, today, nextYearStart(kind, year, answer.starts));
  const add = async () => {
    if (!start || !person) return;
    setBusy(true);
    await command(words(t('added')), () => addReport(kindId, start, person), {
      undoDirect: true,
      after: (r) => router.push(`/reports/${r.id}`),
    });
    setBusy(false);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={t('newReport')}
      size="sm"
      footer={
        <>
          <Button className="max-sm:h-11" onClick={onClose}>
            {tc('common.cancel')}
          </Button>
          <Button
            variant="primary"
            className="max-sm:h-11"
            disabled={busy || !start || !person}
            onClick={() => void add()}
          >
            {t('start')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('cols.report')}>
          {(p) => (
            <Select
              {...p}
              value={kindId}
              onValueChange={setKindId}
              options={kinds.map((k) => ({ value: k.id, label: reportName(k, locale, t) || pickName(locale, k) }))}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('year')}>
            {(p) => (
              <Select
                {...p}
                value={String(year)}
                onValueChange={(v) => setYear(Number(v))}
                options={answer.years.map((y) => ({ value: String(y), label: String(y) }))}
              />
            )}
          </Field>
          <Field label={t('periodWord')} error={start ? undefined : t('allTaken')}>
            {(p) => (
              <Select
                {...p}
                // a new list of periods is a new box: the one drawn before could keep a period it no longer holds
                key={`${kindId}:${year}`}
                value={start}
                onValueChange={setPicked}
                disabled={!start}
                options={free.map((d) => ({
                  value: d,
                  label: periodName(
                    kind,
                    d,
                    locale,
                    t,
                    true,
                    kind.follows === 'appraisal' ? answer.starts[year] : undefined,
                  ),
                }))}
              />
            )}
          </Field>
        </div>
        <Field label={t('responsible')}>
          {(p) => (
            <Select
              {...p}
              value={person}
              onValueChange={setPerson}
              options={answer.people.map((id) => ({ value: id, label: people[id] ?? '—' }))}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
