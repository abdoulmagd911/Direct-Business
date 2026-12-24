'use client';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { formatNumber } from '@/core/i18n/format';
import { Button, buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { useChanged } from '@/ui/use-changed';
import {
  bandForms,
  bandsOf,
  bandsProblem,
  pointsProblems,
  type BandForm,
  type PointsRow,
  type PointsTable,
  type Setup,
} from '../../setup';
import { useAct } from './SetupTree';

/**
 * Grade bands (Landing 62d; V669): the bands in force, each a name and the scores it runs from and to, edited as rows
 * and saved together. Until an admin saves their own, the starting bands (a setting) are the ones in force, and the
 * screen says so. Save stays shut, with the reason in words, while the rows do not hold together.
 */
export function SetupBands({ setup }: { setup: Setup }) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const { busy, act } = useAct();
  const [rows, setRows] = useState<BandForm[]>(() => bandForms(setup.bands));
  const [seen, setSeen] = useState(setup.bands);
  // what was saved (or undone) arrives as new props: the rows follow it
  if (seen !== setup.bands) {
    setSeen(setup.bands);
    setRows(bandForms(setup.bands));
  }
  const problem = bandsProblem(rows);
  const changed = JSON.stringify(bandsOf(rows)) !== JSON.stringify(setup.bands) && problem === null;
  const set = (i: number, k: keyof BandForm, v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  return (
    <section aria-labelledby="setup-bands" className="flex flex-col gap-4" data-setup-part="bands">
      <h2 id="setup-bands" className="font-display text-lg font-semibold">
        {ts('part.bands')}
      </h2>
      {!setup.bands_saved ? (
        <p className="text-base text-muted" data-setup-bands-starting>
          {ts('bandsStarting')}
        </p>
      ) : null}
      <div className="rounded-xl border border-border bg-raised p-4 shadow-1">
        <ul className="flex flex-col gap-3" aria-label={ts('part.bands')}>
          {rows.map((r, i) => (
            <li
              key={i}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
              data-setup-band={i}
              data-setup-band-bad={problem?.row === i ? problem.problem : undefined}
            >
              <Field label={t('grade')} className="max-sm:col-span-3">
                {(p) => (
                  <Input
                    {...p}
                    dir="auto"
                    maxLength={40}
                    value={r.label}
                    onChange={(e) => set(i, 'label', e.target.value)}
                  />
                )}
              </Field>
              <Field label={ts('fromPct')}>
                {(p) => (
                  <Input
                    {...p}
                    inputMode="decimal"
                    className="font-data"
                    value={r.from_pct}
                    onChange={(e) => set(i, 'from_pct', e.target.value)}
                  />
                )}
              </Field>
              <Field label={ts('toPct')}>
                {(p) => (
                  <Input
                    {...p}
                    inputMode="decimal"
                    className="font-data"
                    value={r.to_pct}
                    onChange={(e) => set(i, 'to_pct', e.target.value)}
                  />
                )}
              </Field>
              <IconButton
                size="sm"
                label={`${tc('remove')}: ${r.label || ts('band')}`}
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
                data-setup-act="remove-band"
                className="max-sm:size-11"
              />
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button
            size="sm"
            className="max-sm:h-11"
            onClick={() => setRows([...rows, { label: '', from_pct: '', to_pct: '' }])}
            data-setup-add="band"
          >
            <Plus aria-hidden="true" />
            {ts('addBand')}
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            {problem ? (
              <span className="text-sm text-danger" role="status" data-setup-bands-problem={problem.problem}>
                {ts(`bandProblem.${problem.problem}`)}
              </span>
            ) : null}
            <Button
              variant="primary"
              className="max-sm:h-11"
              loading={busy}
              disabled={problem !== null || (!changed && setup.bands_saved)}
              onClick={() =>
                void act(ts('done.saved'), () => rpc('appraisal_grade_bands_save', { p_bands: bandsOf(rows) as never }))
              }
              data-setup-save="bands"
            >
              {tc('save')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

type PointsForm = { isNew: boolean; key: string; name_en: string; name_ar: string; full: string; rows: PointsRow[] };

/**
 * Points tables (Landing 62d; V669): a table says how many points a band of attainment is worth, and what full marks
 * are. Added, edited and removed by clicks; one an item is scored by cannot be removed, and the screen says how many
 * items use it.
 */
export function SetupPoints({ setup }: { setup: Setup }) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const { busy, act } = useAct();
  const [form, setForm] = useState<PointsForm | null>(null);
  const changed = useChanged(form === null ? null : 'open', form);
  const [tried, setTried] = useState(false);
  const [gone, setGone] = useState<PointsTable | null>(null);
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const open = (x: PointsTable | null) => {
    setTried(false);
    setForm(
      x
        ? {
            isNew: false,
            key: x.key,
            name_en: x.name_en,
            name_ar: x.name_ar,
            full: String(x.full_marks),
            rows: x.bands.map((b) => ({ from_pct: String(b.from_pct), points: String(b.points) })),
          }
        : { isNew: true, key: '', name_en: '', name_ar: '', full: '', rows: [{ from_pct: '0', points: '0' }] },
    );
  };
  const bad = form ? pointsProblems(form.key, form.name_en, form.name_ar, form.full, form.rows) : [];
  const save = async () => {
    if (!form) return;
    setTried(true);
    if (bad.length > 0) return;
    await act(
      ts('done.saved'),
      () =>
        rpc('appraisal_points_table_save', {
          p_key: form.key.trim(),
          p_name_en: form.name_en.trim(),
          p_name_ar: form.name_ar.trim(),
          p_full_marks: Number(form.full),
          p_bands: form.rows
            .map((r) => ({ from_pct: Number(r.from_pct), points: Number(r.points) }))
            .sort((a, b) => a.from_pct - b.from_pct) as never,
        }),
      () => setForm(null),
    );
  };
  const setRow = (i: number, k: keyof PointsRow, v: string) =>
    form ? setForm({ ...form, rows: form.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }) : undefined;

  return (
    <section aria-labelledby="setup-points" className="flex flex-col gap-4" data-setup-part="points">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="setup-points" className="font-display text-lg font-semibold">
          {ts('part.points')}
        </h2>
        <Button variant="primary" className="max-sm:h-11" onClick={() => open(null)} data-setup-add="points">
          <Plus aria-hidden="true" />
          {ts('addPoints')}
        </Button>
      </div>
      {setup.points_tables.length === 0 ? (
        <DataState kind="empty" message={ts('noPoints')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {setup.points_tables.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-raised px-4 py-3 shadow-1"
              data-setup-points={x.key}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-semibold text-strong [overflow-wrap:anywhere]">
                    {locale === 'ar' ? x.name_ar : x.name_en}
                  </h3>
                  <span className="font-data text-sm text-muted">{x.key}</span>
                  {x.locked ? (
                    <StatusChip tone="neutral">
                      <span data-setup-points-locked>{t('step.locked')}</span>
                    </StatusChip>
                  ) : null}
                </span>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  <span>
                    {ts('fullMarks')} <span className="font-data text-strong">{num(x.full_marks)}</span>
                  </span>
                  <span className="font-data">
                    {x.bands.map((b) => `${num(b.from_pct)}% → ${num(b.points)}`).join(' · ')}
                  </span>
                  <span data-setup-used>{ts('usedByItems', { count: x.used })}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!x.locked ? (
                  <Button size="sm" className="max-sm:h-11" onClick={() => open(x)} data-setup-act="edit-points">
                    <Pencil aria-hidden="true" />
                    {tc('edit')}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  className="max-sm:h-11"
                  disabled={x.used > 0}
                  onClick={() => setGone(x)}
                  data-setup-act="remove-points"
                >
                  <Trash2 aria-hidden="true" />
                  {tc('remove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={form !== null}
        onOpenChange={(o) => {
          if (!o) setForm(null);
        }}
        title={form?.isNew ? ts('addPoints') : ts('editPoints', { name: form?.name_en ?? '' })}
        closeLabel={tc('close')}
        size="md"
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setForm(null)}>{tc('cancel')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void save()} data-setup-save="points">
              {tc('save')}
            </Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2" data-setup-points-form>
            <Field
              label={ts('titleEn')}
              error={tried && bad.includes('name_en') ? ts('need') : undefined}
              required={tc('required')}
            >
              {(p) => (
                <Input
                  {...p}
                  maxLength={120}
                  value={form.name_en}
                  onChange={(e) => setForm({ ...form, name_en: e.target.value })}
                />
              )}
            </Field>
            <Field
              label={ts('titleAr')}
              error={tried && bad.includes('name_ar') ? ts('need') : undefined}
              required={tc('required')}
            >
              {(p) => (
                <Input
                  {...p}
                  dir="rtl"
                  maxLength={120}
                  value={form.name_ar}
                  onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
                />
              )}
            </Field>
            {form.isNew ? (
              <Field
                label={ts('key')}
                error={tried && bad.includes('key') ? ts('keyBad') : undefined}
                required={tc('required')}
              >
                {(p) => (
                  <Input
                    {...p}
                    className="font-data"
                    maxLength={40}
                    value={form.key}
                    onChange={(e) => setForm({ ...form, key: e.target.value })}
                  />
                )}
              </Field>
            ) : null}
            <Field
              label={ts('fullMarks')}
              error={tried && bad.includes('full') ? ts('fullBad') : undefined}
              required={tc('required')}
            >
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  className="font-data"
                  value={form.full}
                  onChange={(e) => setForm({ ...form, full: e.target.value })}
                />
              )}
            </Field>
            <ul className="flex flex-col gap-3 sm:col-span-2" aria-label={ts('pointsBands')}>
              {form.rows.map((r, i) => (
                <li
                  key={i}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3"
                  data-setup-points-row={i}
                >
                  <Field label={ts('fromPct')}>
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        className="font-data"
                        value={r.from_pct}
                        onChange={(e) => setRow(i, 'from_pct', e.target.value)}
                      />
                    )}
                  </Field>
                  <Field label={ts('points')}>
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        className="font-data"
                        value={r.points}
                        onChange={(e) => setRow(i, 'points', e.target.value)}
                      />
                    )}
                  </Field>
                  <IconButton
                    size="sm"
                    label={`${tc('remove')}: ${ts('band')} ${i + 1}`}
                    icon={<Trash2 aria-hidden="true" />}
                    onClick={() => setForm({ ...form, rows: form.rows.filter((_, j) => j !== i) })}
                  />
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button
                size="sm"
                className="max-sm:h-11"
                onClick={() => setForm({ ...form, rows: [...form.rows, { from_pct: '', points: '' }] })}
                data-setup-add="points-row"
              >
                <Plus aria-hidden="true" />
                {ts('addBand')}
              </Button>
              {tried && bad.includes('rows') ? (
                <span className="text-sm text-danger" role="status">
                  {ts('pointsRowsBad')}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>

      <Confirm
        open={gone !== null}
        onOpenChange={(o) => {
          if (!o) setGone(null);
        }}
        title={gone ? ts('ask.removePoints', { name: locale === 'ar' ? gone.name_ar : gone.name_en }) : ''}
        cancelLabel={tc('cancel')}
        confirmLabel={tc('remove')}
        busy={busy}
        onConfirm={async () => {
          if (!gone) return;
          await act(
            ts('done.removed'),
            () => rpc('appraisal_points_table_remove', { p_key: gone.key }),
            () => setGone(null),
          );
        }}
      />
    </section>
  );
}

/**
 * The starting values (Landing 62d; V669): what a NEW cycle, item and template begin with — the pass mark, the cap,
 * the sections and their weights — and the grade bands in force until an admin saves their own. Read back here;
 * changed in Settings → Targets, where every setting is changed with a reason and kept in the log.
 */
export function SetupStarting({ setup }: { setup: Setup }) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const locale = useLocale() as 'en' | 'ar';
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const s = setup.starting;
  const total = s.section_weights.reduce((sum, x) => sum + x.weight, 0);
  const row =
    'flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-border px-4 py-3 first:border-t-0';
  return (
    <section aria-labelledby="setup-starting" className="flex flex-col gap-4" data-setup-part="starting">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="setup-starting" className="font-display text-lg font-semibold">
          {ts('part.starting')}
        </h2>
        {s.can_edit ? (
          <Link
            href="/settings/performance"
            className={cn(buttonVariants({ variant: 'primary' }), 'max-sm:h-11')}
            data-setup-change-starting
          >
            <Pencil aria-hidden="true" />
            {ts('changeInSettings')}
          </Link>
        ) : null}
      </div>
      <dl className="rounded-xl border border-border bg-raised shadow-1">
        <div className={row}>
          <dt className="text-base text-muted">{ts('startPass')}</dt>
          <dd className="font-data text-base font-semibold text-strong" data-setup-start="pass_mark">
            {num(s.pass_mark)}%
          </dd>
        </div>
        <div className={row}>
          <dt className="text-base text-muted">{ts('startCap')}</dt>
          <dd className="font-data text-base font-semibold text-strong" data-setup-start="item_cap_pct">
            {num(s.item_cap_pct)}%
          </dd>
        </div>
        <div className={row}>
          <dt className="text-base text-muted">{ts('startSections')}</dt>
          <dd className="flex flex-wrap gap-2" data-setup-start="section_weights">
            {s.section_weights.length === 0
              ? '—'
              : s.section_weights.map((x) => (
                  <span
                    key={x.code}
                    className="rounded-pill border border-border-strong px-2.5 py-0.5 text-sm text-strong"
                  >
                    {locale === 'ar' ? x.title_ar : x.title_en} <span className="font-data">{num(x.weight)}</span>
                  </span>
                ))}
            {s.section_weights.length > 0 ? (
              <span className="text-sm text-muted">
                {t('total')} <span className="font-data text-strong">{num(total)}</span>
              </span>
            ) : null}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-base text-muted">{ts('startBands')}</dt>
          <dd className="flex flex-wrap gap-2" data-setup-start="grade_bands_start">
            {s.grade_bands_start.map((b) => (
              <span
                key={b.label}
                className="rounded-pill border border-border-strong px-2.5 py-0.5 text-sm text-strong"
              >
                <bdi>{b.label}</bdi>{' '}
                <span className="font-data">
                  {num(b.from_pct)}–{num(b.to_pct)}
                </span>
              </span>
            ))}
          </dd>
        </div>
      </dl>
    </section>
  );
}
