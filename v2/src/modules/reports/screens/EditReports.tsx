'use client';
import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type PointerEvent, type ReactNode } from 'react';
import { command } from '@/core/commands/command';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { measureName, sectionName } from '../export/outline';
import { removeKind, saveSetUp } from '../save';
import {
  numberSample,
  pickName,
  step,
  type IndicatorSource,
  type Numbering,
  type SetUpAnswer,
  type SetUpIndicator,
  type SetUpSection,
} from '../types';
import { useReportWords } from './words';

type Keyed<T> = T & { key: string };
type Section = Keyed<SetUpSection>;
type Indicator = Keyed<SetUpIndicator>;
type KindDraft = Omit<SetUpAnswer['kinds'][number], 'id' | 'sections' | 'indicators'> & {
  id: string | null;
  sections: Section[];
  indicators: Indicator[];
};
const NEW = 'new';
const SOME = 4;
const FINANCE: IndicatorSource[] = ['revenue', 'cost', 'profit', 'bookings'];

const keyed = <T extends { id: string | null }>(list: T[]): Keyed<T>[] =>
  list.map((x, i) => ({ ...x, key: x.id ?? `n${i}` }));
const draftOf = (k: SetUpAnswer['kinds'][number]): KindDraft => ({
  ...k,
  sections: keyed(k.sections),
  indicators: keyed(k.indicators),
});

/** What a new kind starts from: the sections of the first kind, and a length no kind has yet. */
function newKind(a: SetUpAnswer): KindDraft {
  const from = a.kinds[0];
  const months = [6, 12, 3, 1].find((m) => !a.kinds.some((k) => k.months === m)) ?? 6;
  const sections = from?.sections ?? a.types.map((t) => ({ type: t.type, name_en: null, name_ar: null, shown: true }));
  return {
    id: null,
    name_en: '',
    name_ar: null,
    months,
    follows: 'department',
    due_day: from?.due_day ?? 5,
    pdf: true,
    pptx: true,
    csv: true,
    english: true,
    arabic: true,
    shown: true,
    version: 1,
    used: false,
    sections: keyed(sections.map((s) => ({ ...s, id: null }))),
    indicators: keyed((from?.indicators ?? []).map((i) => ({ ...i, id: null }))),
  };
}

/**
 * Edit reports (Landing 79, boards 48 and 49; V719): what a kind of report holds, in what order and under what names,
 * how reports are numbered, how they are exported, when they are due. A name typed is the name in the language on
 * screen. Nothing is written before Save; a report already issued keeps what it was issued with.
 */
export function EditReports({ setUp, back }: { setUp: SetUpAnswer; back: string }) {
  const { t, locale } = useReportWords();
  const tc = useTranslations();
  const router = useRouter();
  const words = useCommandWords();
  const [kinds] = useState(() => setUp.kinds.map(draftOf));
  const [at, setAt] = useState(setUp.kinds[0]?.id ?? NEW);
  const [kind, setKind] = useState<KindDraft>(() => (setUp.kinds[0] ? draftOf(setUp.kinds[0]) : newKind(setUp)));
  const [numbering, setNumbering] = useState(setUp.numbering);
  const [next, setNext] = useState(() => String(setUp.numbering.next).padStart(setUp.numbering.digits, '0'));
  const [due, setDue] = useState(String(kind.due_day));
  const [allRows, setAllRows] = useState(false);
  const [added, setAdded] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = kinds.find((k) => k.id === at) ?? null;
  const change = (c: Partial<KindDraft>) => setKind((k) => ({ ...k, ...c }));
  const n: Numbering = { ...numbering, next: Number(next), digits: Math.min(Math.max(next.trim().length, 1), 6) };
  const dirty =
    JSON.stringify(kind) !== JSON.stringify(start) ||
    due !== String(kind.due_day) ||
    JSON.stringify(n) !== JSON.stringify(setUp.numbering);
  const name = locale === 'ar' ? 'name_ar' : 'name_en';
  const nameOk = !!(kind.name_en?.trim() || kind.name_ar?.trim());
  const dueOk = /^\d{1,2}$/.test(due) && Number(due) >= 1 && Number(due) <= 28;
  const nextOk = /^\d{1,6}$/.test(next) && Number(next) > numbering.used;
  const prefixOk = /^[A-Z0-9]{1,8}$/.test(numbering.prefix);
  const ok =
    nameOk &&
    dueOk &&
    nextOk &&
    prefixOk &&
    (kind.english || kind.arabic) &&
    kind.indicators.every((i) => i.source !== 'typed' || i.name_en?.trim() || i.name_ar?.trim());

  const open = (id: string) => {
    const k = id === NEW ? newKind(setUp) : kinds.find((x) => x.id === id)!;
    setAt(id);
    setKind(k);
    setDue(String(k.due_day));
    setNumbering(setUp.numbering);
    setNext(String(setUp.numbering.next).padStart(setUp.numbering.digits, '0'));
    setAllRows(false);
  };
  const leave = (to: string) =>
    dirty ? setAsking(to) : to === 'close' ? router.push(back, { scroll: false }) : open(to);
  const save = async () => {
    setBusy(true);
    const { sections, indicators, ...rest } = kind;
    await command(
      words(t('setUpSaved')),
      () =>
        saveSetUp(
          {
            ...rest,
            // the English name is the one a kind must have: typed only in Arabic, it stands for both
            name_en: rest.name_en?.trim() || rest.name_ar,
            due_day: Number(due),
            sections,
            indicators,
          },
          n,
        ),
      { undoDirect: true, after: () => router.push(back, { scroll: false }) },
    );
    setBusy(false);
  };

  const newKey = () => {
    setAdded(added + 1);
    return `a${added}`;
  };
  const freeTypes = setUp.types.filter((x) => x.typed || !kind.sections.some((s) => s.type === x.type));
  const kpiName = (i: SetUpIndicator) => setUp.kpis.find((k) => k.code === i.category_code);
  /** An indicator's own word, shown while it has no name of its own. */
  const wordOf = (i: SetUpIndicator) =>
    i.source === 'typed'
      ? t('typedName')
      : measureName({ name_en: null, name_ar: null, ...kpiName(i), source: i.source }, locale, t);
  const addIndicator = (source: IndicatorSource, category_code: string | null) => {
    setAllRows(true);
    change({
      indicators: [
        ...kind.indicators,
        { id: null, key: newKey(), source, category_code, name_en: null, name_ar: null, percent: false, shown: true },
      ],
    });
  };
  const choices: { key: string; label: string; add: () => void }[] = [
    ...FINANCE.map((s) => ({ key: s, label: t(`sources.${s}`), add: () => addIndicator(s, null) })),
    ...setUp.kpis.flatMap((k) => [
      { key: `${k.code}:count`, label: pickName(locale, k), add: () => addIndicator('kpi_count', k.code) },
      ...(k.value
        ? [
            {
              key: `${k.code}:value`,
              label: t('inSar', { name: pickName(locale, k) }),
              add: () => addIndicator('kpi_value', k.code),
            },
          ]
        : []),
    ]),
    { key: 'typed', label: t('typedName'), add: () => addIndicator('typed', null) },
  ];
  const list = <T extends Section | Indicator>(
    label: string,
    rows: T[],
    set: (rows: T[]) => void,
    wordOfRow: (r: T) => string,
    extra?: (r: T, set: (c: Partial<T>) => void) => ReactNode,
    limit?: number,
  ) => (
    <Rows
      label={label}
      rows={rows}
      onChange={set}
      nameOf={(r) => pickName(locale, r) || wordOfRow(r)}
      input={(r, setRow) => (
        <Input
          aria-label={t('nameOf', { name: wordOfRow(r) })}
          placeholder={wordOfRow(r)}
          maxLength={60}
          value={r[name] ?? ''}
          onChange={(e) => setRow({ [name]: e.target.value || null } as Partial<T>)}
          className="min-w-0 flex-1"
        />
      )}
      extra={extra}
      limit={limit}
    />
  );
  const switchRow = (key: string, label: string, on: boolean, set: (v: boolean) => void) => (
    <li
      key={key}
      className="flex min-h-12 items-center justify-between gap-3 border-t border-border px-4 py-1 first:border-t-0"
    >
      <span className="font-medium text-strong">{label}</span>
      <Switch label={label} checked={on} onCheckedChange={set} />
    </li>
  );
  const group = 'flex flex-col gap-2';
  const title = (word: string, count?: number, end?: ReactNode) => (
    <div className="flex min-h-9 items-center gap-2">
      <h3 className="font-semibold text-strong">{word}</h3>
      {count === undefined ? null : (
        <StatusChip tone="neutral">
          <span className="font-data">{count}</span>
        </StatusChip>
      )}
      <span className="ms-auto">{end}</span>
    </div>
  );
  const adder = (label: string, items: { key: string; label: string; add: () => void }[]) =>
    items.length === 0 ? null : (
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" className="max-sm:h-11" icon={<Plus aria-hidden="true" />}>
            {label}
          </Button>
        </MenuTrigger>
        <MenuContent align="end" className="max-h-[50dvh] overflow-y-auto">
          {items.map((i) => (
            <MenuItem key={i.key} onSelect={i.add}>
              {i.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    );
  return (
    <Dialog
      open
      dirty={dirty}
      onOpenChange={(o) => (o ? undefined : leave('close'))}
      title={t('editReports')}
      footer={
        <>
          {kind.id && !kind.used ? (
            <Button
              variant="danger"
              className="me-auto max-sm:h-11"
              disabled={busy}
              onClick={() => setAsking('remove')}
            >
              {tc('common.remove')}
            </Button>
          ) : null}
          <Button className="max-sm:h-11" onClick={() => leave('close')} disabled={busy}>
            {tc('common.cancel')}
          </Button>
          <Button variant="primary" className="max-sm:h-11" onClick={() => void save()} disabled={busy || !ok}>
            {tc('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6" data-edit-reports={at}>
        <div className={group}>
          <div
            role="group"
            aria-label={t('cols.report')}
            className="flex flex-wrap gap-1 rounded-xl bg-surface p-1 sm:rounded-pill"
          >
            {[...kinds.map((k) => ({ id: k.id!, label: pickName(locale, k) })), { id: NEW, label: t('addKind') }].map(
              (k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={k.id === at}
                  onClick={() => (k.id === at ? undefined : leave(k.id))}
                  className={cn(
                    'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-pill px-4 font-medium focus-visible:outline-2 focus-visible:outline-focus sm:min-h-10',
                    k.id === at ? 'bg-primary font-semibold text-on-primary' : 'text-strong hover:bg-raised',
                  )}
                >
                  {k.id === NEW ? <Plus className="size-4" aria-hidden="true" /> : null}
                  {k.label}
                </button>
              ),
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tc('common.name')} error={nameOk ? undefined : t('nameNeeded')}>
              {(p) => (
                <Input
                  {...p}
                  maxLength={60}
                  value={kind[name] ?? ''}
                  placeholder={pickName(locale, kind)}
                  onChange={(e) => change({ [name]: e.target.value || null })}
                />
              )}
            </Field>
            <Field label={t('covers')}>
              {(p) => (
                <Select
                  {...p}
                  value={String(kind.months)}
                  disabled={kind.used}
                  onValueChange={(v) => change({ months: Number(v) })}
                  options={[1, 3, 6, 12].map((m) => ({ value: String(m), label: t('months', { count: m }) }))}
                />
              )}
            </Field>
            <Field label={t('follows')}>
              {(p) => (
                <Select
                  {...p}
                  value={kind.follows}
                  disabled={kind.used}
                  onValueChange={(v) => change({ follows: v as KindDraft['follows'] })}
                  options={(['department', 'appraisal'] as const).map((f) => ({ value: f, label: t(`years.${f}`) }))}
                />
              )}
            </Field>
            <Field label={t('dueDay')} error={dueOk ? undefined : t('range', { min: 1, max: 28 })}>
              {(p) => <Input {...p} inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} />}
            </Field>
          </div>
        </div>
        <div className={group}>
          {title(
            t('sections'),
            kind.sections.length,
            adder(
              t('addSection'),
              freeTypes.map((x) => ({
                key: x.type,
                label: sectionName({ type: x.type, name_en: null, name_ar: null }, kind.months, locale, t),
                add: () =>
                  change({
                    sections: [
                      ...kind.sections,
                      { id: null, key: newKey(), type: x.type, name_en: null, name_ar: null, shown: true },
                    ],
                  }),
              })),
            ),
          )}
          {list(
            t('sections'),
            kind.sections,
            (sections) => change({ sections }),
            (s) => sectionName({ type: s.type, name_en: null, name_ar: null }, kind.months, locale, t),
          )}
        </div>
        {kind.sections.some((s) => s.type === 'plan_indicators') ? (
          <div className={group}>
            {title(t('types.plan_indicators'), kind.indicators.length, adder(t('addIndicator'), choices))}
            {list(
              t('types.plan_indicators'),
              kind.indicators,
              (indicators) => change({ indicators }),
              wordOf,
              (i, setRow) =>
                i.source === 'typed' ? (
                  <button
                    type="button"
                    aria-pressed={i.percent}
                    aria-label={t('percentOf', { name: pickName(locale, i) || wordOf(i) })}
                    onClick={() => setRow({ percent: !i.percent })}
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-pill border font-data font-semibold focus-visible:outline-2 focus-visible:outline-focus max-sm:size-11',
                      i.percent ? 'border-sel bg-sel text-on-sel' : 'border-border-strong text-muted',
                    )}
                  >
                    %
                  </button>
                ) : null,
              allRows ? undefined : SOME,
            )}
            {!allRows && kind.indicators.length > SOME ? (
              <Button variant="link" className="min-h-11 self-start" onClick={() => setAllRows(true)}>
                {t('showAllN', { count: kind.indicators.length })}
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className={group}>
          {title(
            t('number'),
            undefined,
            <bdi className="font-data font-semibold text-strong" data-number-sample>
              {nextOk && prefixOk ? numberSample(n) : '—'}
            </bdi>,
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('prefix')} error={prefixOk ? undefined : t('prefixRule')}>
              {(p) => (
                <Input
                  {...p}
                  dir="ltr"
                  maxLength={8}
                  value={numbering.prefix}
                  onChange={(e) => setNumbering({ ...numbering, prefix: e.target.value.toUpperCase() })}
                />
              )}
            </Field>
            <Field label={t('format')}>
              {(p) => (
                <Select
                  {...p}
                  value={numbering.format}
                  onValueChange={(v) => {
                    const format = v as Numbering['format'];
                    // a number without its year cannot start again each year: two reports would share it
                    setNumbering({
                      ...numbering,
                      format,
                      restarts: format === 'prefix_number' ? 'never' : numbering.restarts,
                    });
                  }}
                  options={(['prefix_year_number', 'year_number', 'prefix_number'] as const).map((f) => ({
                    value: f,
                    label: t(`numberFormats.${f}`),
                  }))}
                />
              )}
            </Field>
            <Field label={t('nextNumber')} error={nextOk ? undefined : t('numberAfter', { used: numbering.used })}>
              {(p) => (
                <Input
                  {...p}
                  dir="ltr"
                  inputMode="numeric"
                  value={next}
                  onChange={(e) => setNext(e.target.value.trim())}
                />
              )}
            </Field>
            <Field label={t('restarts')}>
              {(p) => (
                <Select
                  {...p}
                  value={numbering.restarts}
                  disabled={numbering.format === 'prefix_number'}
                  onValueChange={(v) => setNumbering({ ...numbering, restarts: v as Numbering['restarts'] })}
                  options={(['year', 'never'] as const).map((r) => ({ value: r, label: t(`restart.${r}`) }))}
                />
              )}
            </Field>
          </div>
        </div>
        <div className={group}>
          {title(t('export'))}
          <ul className="rounded-lg border border-border">
            {(['pdf', 'pptx', 'csv'] as const).map((f) =>
              switchRow(f, t(`formats.${f}`), kind[f], (v) => change({ [f]: v })),
            )}
          </ul>
          <ul className="rounded-lg border border-border">
            {(['english', 'arabic'] as const).map((l) =>
              switchRow(l, t(`langs.${l === 'english' ? 'en' : 'ar'}`), kind[l], (v) => change({ [l]: v })),
            )}
          </ul>
          <ul className="rounded-lg border border-border">
            {switchRow('shown', t('offered'), kind.shown, (shown) => change({ shown }))}
          </ul>
        </div>
      </div>
      <Confirm
        open={asking !== null}
        onOpenChange={(o) => (o ? undefined : setAsking(null))}
        title={
          asking === 'remove' ? t('removeTitle', { name: pickName(locale, kind) }) : tc('pages.overview.leaveTitle')
        }
        cancelLabel={asking === 'remove' ? tc('common.cancel') : tc('pages.overview.stay')}
        confirmLabel={asking === 'remove' ? tc('common.remove') : tc('pages.overview.leave')}
        onConfirm={async () => {
          const to = asking;
          if (to === 'remove') {
            const id = kind.id!;
            await command(words(t('removed', { name: pickName(locale, kind) })), () => removeKind(id), {
              undoDirect: true,
              after: () => router.push(back, { scroll: false }),
            });
          } else if (to === 'close') router.push(back, { scroll: false });
          else if (to) open(to);
          setAsking(null);
        }}
      />
    </Dialog>
  );
}

/** A list put in order: dragged by its handle or moved by its arrows, each row named, switched, removed. */
function Rows<T extends { key: string; shown: boolean }>({
  label,
  rows,
  onChange,
  nameOf,
  input,
  extra,
  limit,
}: {
  label: string;
  rows: T[];
  onChange: (rows: T[]) => void;
  nameOf: (r: T) => string;
  input: (r: T, set: (c: Partial<T>) => void) => ReactNode;
  extra?: (r: T, set: (c: Partial<T>) => void) => ReactNode;
  limit?: number;
}) {
  const { t } = useReportWords();
  const [dragged, setDragged] = useState<string | null>(null);
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!dragged) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-edit-row]')
      ?.dataset.editRow;
    const from = rows.findIndex((r) => r.key === dragged);
    const to = rows.findIndex((r) => r.key === over);
    if (from < 0 || to < 0 || from === to) return;
    const out = [...rows];
    out.splice(to, 0, ...out.splice(from, 1));
    onChange(out);
  };
  if (rows.length === 0) return null;
  return (
    <ul aria-label={label} className="rounded-lg border border-border">
      {rows.slice(0, limit).map((r, i) => {
        const name = nameOf(r);
        const set = (c: Partial<T>) => onChange(rows.map((x) => (x.key === r.key ? { ...x, ...c } : x)));
        return (
          <li
            key={r.key}
            data-edit-row={r.key}
            className="flex items-center gap-1 border-t border-border p-2 first:border-t-0 max-sm:flex-wrap"
          >
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing max-sm:h-11"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragged(r.key);
              }}
              onPointerMove={move}
              onPointerUp={() => setDragged(null)}
              onPointerCancel={() => setDragged(null)}
            >
              <GripVertical className="size-5" />
            </span>
            <span
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2 max-sm:basis-[calc(100%-3rem)]',
                !r.shown && 'opacity-60',
              )}
            >
              {input(r, set)}
              {extra?.(r, set)}
            </span>
            <span className="flex items-center gap-1 max-sm:ms-auto">
              <Switch
                label={t('show', { name })}
                checked={r.shown}
                onCheckedChange={(v) => set({ shown: v } as Partial<T>)}
              />
              <IconButton
                size="sm"
                label={t('up', { name })}
                disabled={i === 0}
                icon={<ChevronUp />}
                onClick={() => onChange(step(rows, i, -1))}
              />
              <IconButton
                size="sm"
                label={t('down', { name })}
                disabled={i === rows.length - 1}
                icon={<ChevronDown />}
                onClick={() => onChange(step(rows, i, 1))}
              />
              <IconButton
                size="sm"
                label={t('removeRow', { name })}
                icon={<Trash2 />}
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
