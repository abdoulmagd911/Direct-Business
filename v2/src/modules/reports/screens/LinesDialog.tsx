'use client';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Button } from '@/ui/Button';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { useChanged } from '@/ui/use-changed';
import { saveLines } from '../save';
import { step, type Line, type Report, type Section } from '../types';
import { useReportWords } from './words';

const NOBODY = 'none';
const BLANK: Line = { id: null, body: '', person_id: null, on: null, open: true };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A line that holds something (it was saved before, or has a person, a day or Solved) and says nothing. */
const wordless = (l: Line) => !l.body.trim() && !!(l.id || l.person_id || l.on || !l.open);
const notADay = (l: Line) => !!l.on && !DAY.test(l.on);

/**
 * The lines of a typed section: written, given to a person, dated, put in order, removed. Nothing is saved before Save.
 * A line that cannot be kept as it was typed is said at its box, and nothing is saved (V895): a day without words was
 * left out while the page said "saved". Only a line nobody touched is left out; a line goes by its Remove.
 */
export function LinesDialog({
  report,
  section,
  name,
  lines,
  people,
  names,
  onClose,
}: {
  report: Report;
  section: Section;
  name: string;
  lines: Line[];
  people: string[];
  names: Record<string, string>;
  onClose: () => void;
}) {
  const { t } = useReportWords();
  const tc = useTranslations('common');
  const words = useCommandWords();
  const [list, setList] = useState<(Line & { key: number })[]>(() =>
    (lines.length ? lines : [BLANK]).map((l, key) => ({ ...l, key })),
  );
  const changed = useChanged('open', list);
  const [next, setNext] = useState(list.length);
  const [busy, setBusy] = useState(false);
  const change = (key: number, c: Partial<Line>) =>
    setList((all) => all.map((l) => (l.key === key ? { ...l, ...c } : l)));
  const kept = list.filter((l) => l.body.trim());
  const [tried, setTried] = useState(false);
  // the people a line may already name stay in the list, whoever may be given one today
  const all = [...new Set([...people, ...lines.map((l) => l.person_id).filter((id): id is string => !!id)])];
  const save = async () => {
    setTried(true);
    if (list.some((l) => wordless(l) || notADay(l))) return;
    setBusy(true);
    await command(
      words(t('linesSaved', { name })),
      () =>
        saveLines(
          report,
          section.id,
          kept.map(({ id, body, person_id, on, open }) => ({ id, body, person_id, on, open })),
        ),
      { undoDirect: true, after: onClose },
    );
    setBusy(false);
  };
  return (
    <Dialog
      open
      dirty={changed}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={name}
      footer={
        <>
          <Button className="max-sm:h-11" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" className="max-sm:h-11" disabled={busy} onClick={() => void save()}>
            {tc('save')}
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-3">
        {list.map((l, i) => (
          <li key={l.key} className="flex flex-col gap-3 rounded-lg border border-border p-3" data-edit-line>
            <Field label={t('line', { n: i + 1 })} error={tried && wordless(l) ? t('lineNeedsWords') : undefined}>
              {(p) => (
                <Textarea
                  {...p}
                  dir="auto"
                  rows={2}
                  maxLength={2000}
                  value={l.body}
                  onChange={(e) => change(l.key, { body: e.target.value })}
                />
              )}
            </Field>
            {section.type === 'notes' ? null : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('responsible')}>
                  {(p) => (
                    <Select
                      {...p}
                      value={l.person_id ?? NOBODY}
                      onValueChange={(v) => change(l.key, { person_id: v === NOBODY ? null : v })}
                      options={[
                        { value: NOBODY, label: tc('none') },
                        ...all.map((id) => ({ value: id, label: names[id] ?? '—' })),
                      ]}
                    />
                  )}
                </Field>
                <Field label={t('cols.date')} error={tried && notADay(l) ? t('notADay') : undefined}>
                  {(p) => (
                    <DatePicker
                      id={p.id}
                      describedBy={p['aria-describedby']}
                      value={l.on ?? undefined}
                      onChange={(v) => change(l.key, { on: v ?? null })}
                      onClear={() => change(l.key, { on: null })}
                      invalid={notADay(l) ? true : undefined}
                    />
                  )}
                </Field>
              </div>
            )}
            <div className="flex items-center gap-1">
              {section.type === 'challenges' ? (
                <label className="flex flex-1 items-center gap-2 font-medium text-strong">
                  <Switch
                    label={t('solvedLine', { n: i + 1 })}
                    checked={!l.open}
                    onCheckedChange={(v) => change(l.key, { open: !v })}
                  />
                  {t('solved')}
                </label>
              ) : (
                <span className="flex-1" />
              )}
              <IconButton
                size="sm"
                label={t('upLine', { n: i + 1 })}
                icon={<ChevronUp />}
                disabled={i === 0}
                onClick={() => setList((a) => step(a, i, -1))}
              />
              <IconButton
                size="sm"
                label={t('downLine', { n: i + 1 })}
                icon={<ChevronDown />}
                disabled={i === list.length - 1}
                onClick={() => setList((a) => step(a, i, 1))}
              />
              <IconButton
                size="sm"
                label={t('removeLine', { n: i + 1 })}
                icon={<Trash2 />}
                onClick={() => setList((a) => a.filter((x) => x.key !== l.key))}
              />
            </div>
          </li>
        ))}
      </ul>
      <Button
        className="mt-3 max-sm:h-11"
        size="sm"
        icon={<Plus aria-hidden="true" />}
        onClick={() => {
          setList((a) => [...a, { ...BLANK, key: next }]);
          setNext(next + 1);
        }}
      >
        {t('addLine')}
      </Button>
    </Dialog>
  );
}
