'use client';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatMoney, formatNumber } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { nameOf, type OrgPerson } from '@/modules/org/types';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { Select } from '@/ui/Select';
import {
  COUNTED,
  PERIODS,
  changeHow,
  combinesOf,
  formOf,
  formProblems,
  heldOf,
  howOf,
  howWrite,
  measuredAs,
  periodsOf,
  splitKpis,
  sumsOf,
  writesOf,
  type How,
  type Period,
  type PlanKpi,
  type PlanKpis as Read,
  type Sum,
  type TargetForm,
} from '../kpis';
import { kpiFigure, type TypedUnit } from '../pace';

const PERIOD_KEYS: Period[] = [...PERIODS, 'year'];

/**
 * The plan's KPIs by quarter (Landing 62e, V670): each KPI with its target for the four quarters and the year, and the
 * clicks an admin keeps them with — add a KPI from a category, set its targets for the quarters or for the year, hide
 * it (kept, left out of KPI pace), show it again, remove it with a reason. The month rows below stay the place a
 * single month is corrected.
 */
export function PlanKpis({ read, people }: { read: Read; people: OrgPerson[] }) {
  const t = useTranslations('settings.kpis');
  const tc = useTranslations('common');
  const tf = useTranslations('settings.form');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<PlanKpi | 'new' | null>(null);
  const [category, setCategory] = useState('');
  const [form, setForm] = useState<TargetForm>(formOf(null));
  const [how, setHow] = useState<How>(COUNTED);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<PlanKpi | null>(null);

  const { kpis, free } = splitKpis(read.kpis);
  const name = (k: PlanKpi) => (locale === 'ar' && k.name_ar ? k.name_ar : k.name_en);
  const person = (id: string | null) => {
    const p = id ? people.find((x) => x.id === id) : null;
    return p ? nameOf(p, locale) : null;
  };
  const figure = (s: Sum, k: PlanKpi) =>
    k.source === 'typed' ? (
      <span className="font-data [overflow-wrap:anywhere]">
        {kpiFigure(s.value, { measure: 'typed', unit: k.unit }, locale)}
      </span>
    ) : s.count === 0 && s.value === null ? (
      <span className="text-muted">—</span>
    ) : (
      <span className="flex min-w-0 flex-col">
        <span className="font-data">{formatNumber(s.count, locale)}</span>
        {k.has_deal_value && s.value !== null ? (
          <span className="font-data text-xs text-muted [overflow-wrap:anywhere]">
            {t('sar', { amount: formatMoney(s.value, locale) })}
          </span>
        ) : null}
      </span>
    );

  const run = async (done: string, write: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    await command(
      words(done),
      async () => {
        const out = (await write()) as { request_id?: string | null } | null;
        return { request_id: out?.request_id ?? null };
      },
      {
        after: () => {
          after?.();
          router.refresh();
        },
      },
    );
    setBusy(false);
  };

  const open = (k: PlanKpi | 'new') => {
    setEditing(k);
    const first = k === 'new' ? (free[0] ?? null) : k;
    setCategory(first?.category_id ?? '');
    setHow(howOf(first));
    setForm(formOf(k === 'new' ? null : k));
    setTried(false);
  };
  const target = editing === 'new' ? (read.kpis.find((k) => k.category_id === category) ?? null) : editing;
  const typed = how.source === 'typed';
  const dealValue = !typed && (target?.has_deal_value ?? false);
  const problems = editing ? formProblems(form, dealValue, typed) : [];
  const problemOf = (period: Period, field: 'count' | 'value') => {
    const p = tried ? problems.find((x) => x.period === period && x.field === field) : undefined;
    return p ? t(`problem.${p.problem}`) : undefined;
  };
  const measure = target ? howWrite(target, how) : null;
  const writes = target ? writesOf(form, measuredAs(target, how), dealValue) : [];
  // a KPI is a category with a target: a typed one's may be 0 (no complaint at all), a counted one's may not
  const nothing =
    periodsOf(form).every((p) => form.value[p].trim() === '' || (!typed && Number(form.value[p]) === 0)) &&
    (typed || periodsOf(form).every((p) => Number(form.count[p]) === 0)) &&
    (editing === 'new' || measure?.source !== undefined);
  const save = async () => {
    setTried(true);
    if (!target || problems.length > 0 || nothing) return;
    if (writes.length === 0 && !measure) {
      setEditing(null);
      return;
    }
    await run(
      t('done.targets', { name: name(target) }),
      async () => {
        let last: unknown = null;
        if (measure)
          last = await rpc('kpi_measure_set', {
            p_plan: read.plan_id,
            p_category: target.category_id,
            p_values: measure as never,
          });
        for (const w of writes)
          last = await rpc('target_period_set', {
            p_plan: read.plan_id,
            p_category: target.category_id,
            p_period: w.period,
            p_values: w.values as never,
          });
        // one Undo cannot take back several writes, so none is offered: the figures are simply set again
        return writes.length + (measure ? 1 : 0) > 1 ? null : last;
      },
      () => setEditing(null),
    );
  };
  const set = (field: 'count' | 'value', period: Period, v: string) =>
    setForm({ ...form, [field]: { ...form[field], [period]: v } });

  return (
    <section aria-labelledby="kpis-heading" className="flex flex-col gap-3" data-plan-kpis>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="kpis-heading" className="font-display text-lg font-semibold">
            {t('title', { year: read.year })}
          </h2>
          <p className="text-sm text-muted">{t('help')}</p>
        </div>
        {read.can_edit ? (
          <Button
            size="sm"
            className="max-sm:h-11"
            disabled={free.length === 0}
            onClick={() => open('new')}
            data-kpi-add
            data-kpi-add-none={free.length === 0 ? '' : undefined}
          >
            <Plus aria-hidden="true" />
            {t('add')}
          </Button>
        ) : null}
      </div>
      {read.can_edit && free.length === 0 && read.kpis.length > 0 ? (
        <p className="text-sm text-muted" data-kpi-add-why>
          {t('addNone')}
        </p>
      ) : null}
      {kpis.length === 0 ? (
        <DataState kind="empty" message={read.kpis.length === 0 ? t('noCategory') : t('none')} />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-raised" data-kpi-list>
          {kpis.map((k) => {
            const s = sumsOf(k);
            const who = person(k.responsible);
            const held = heldOf(read, k.responsible);
            return (
              <li
                key={k.category_id}
                className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center"
                data-kpi={k.code}
                data-kpi-hidden={k.hidden ? '' : undefined}
              >
                <div className="flex min-w-0 flex-col gap-0.5 lg:w-56 lg:shrink-0">
                  <span className={`font-medium [overflow-wrap:anywhere] ${k.hidden ? 'text-muted' : ''}`}>
                    {name(k)}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    {k.hidden ? (
                      <span data-kpi-hidden-chip>
                        <StatusChip tone="neutral">{t('hidden')}</StatusChip>
                      </span>
                    ) : null}
                    {!k.active ? <StatusChip tone="neutral">{t('retired')}</StatusChip> : null}
                    {k.source === 'typed' ? (
                      <span data-kpi-how>
                        {[t('how.source.typed'), t(`how.direction.${k.direction}`), t(`how.combine.${k.combine}`)].join(
                          ' · ',
                        )}
                        {k.unit === 'sar' ? ` · ${t('how.unit.sar')}` : ''}
                      </span>
                    ) : null}
                    <span data-kpi-responsible>
                      {who && held
                        ? t('responsible', { name: who, held: held.held, max: held.max })
                        : t('responsibleNone')}
                    </span>
                  </span>
                </div>
                <dl className="grid flex-1 grid-cols-4 gap-2 text-sm lg:grid-cols-5" data-kpi-figures>
                  {PERIOD_KEYS.map((p) => (
                    <div
                      key={p}
                      // on a phone the year has a line of its own under the quarters, so a long figure fits
                      className={`flex min-w-0 flex-col gap-0.5 ${
                        p === 'year'
                          ? 'font-semibold max-lg:col-span-4 max-lg:flex-row max-lg:items-baseline max-lg:gap-3 max-lg:border-t max-lg:border-border max-lg:pt-2'
                          : ''
                      }`}
                      data-kpi-period={p}
                    >
                      <dt className="text-xs font-normal text-muted">{t(`period.${p}`)}</dt>
                      <dd data-kpi-count={s[p].count} data-kpi-value={s[p].value ?? undefined}>
                        {figure(s[p], k)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {read.can_edit ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      label={t('act.edit', { name: name(k) })}
                      icon={<Pencil aria-hidden="true" />}
                      disabled={busy || !k.active}
                      onClick={() => open(k)}
                      data-kpi-act="edit"
                    />
                    <IconButton
                      label={t(k.hidden ? 'act.show' : 'act.hide', { name: name(k) })}
                      icon={k.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                      disabled={busy}
                      onClick={() =>
                        void run(t(k.hidden ? 'done.shown' : 'done.hidden', { name: name(k) }), () =>
                          rpc('kpi_hide', { p_plan: read.plan_id, p_category: k.category_id, p_hidden: !k.hidden }),
                        )
                      }
                      data-kpi-act={k.hidden ? 'show' : 'hide'}
                    />
                    <IconButton
                      label={t('act.remove', { name: name(k) })}
                      icon={<Trash2 aria-hidden="true" />}
                      disabled={busy}
                      onClick={() => setRemoving(k)}
                      data-kpi-act="remove"
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        title={editing === 'new' ? t('add') : target ? t('editTitle', { name: name(target) }) : ''}
        closeLabel={tc('close')}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{tc('cancel')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void save()} data-kpi-save>
              {tc('save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4" data-kpi-form>
          {editing === 'new' ? (
            <Field label={t('category')} required={tc('required')}>
              {(p) => (
                <Select
                  {...p}
                  value={category}
                  onValueChange={(v) => {
                    setCategory(v);
                    setHow(howOf(read.kpis.find((k) => k.category_id === v) ?? null));
                  }}
                  options={free.map((k) => ({ value: k.category_id, label: name(k) }))}
                />
              )}
            </Field>
          ) : null}
          <Field label={t('how.label')}>
            {(p) => (
              <Select
                {...p}
                value={how.source}
                disabled={!!target?.source_fixed}
                onValueChange={(v) => {
                  setHow(changeHow(how, { source: v as How['source'] }));
                  setForm({ ...formOf(null), per: form.per });
                }}
                options={(['counted', 'typed'] as const).map((s) => ({ value: s, label: t(`how.source.${s}`) }))}
              />
            )}
          </Field>
          {target?.source_fixed ? (
            <p className="text-sm text-muted" data-kpi-how-fixed={target.source_fixed}>
              {t(`how.fixed.${target.source_fixed}`)}
            </p>
          ) : null}
          {typed ? (
            <div className="grid gap-3 sm:grid-cols-3" data-kpi-how-form>
              <Field label={t('how.unitLabel')}>
                {(p) => (
                  <Select
                    {...p}
                    value={how.unit}
                    onValueChange={(v) => setHow(changeHow(how, { unit: v as TypedUnit }))}
                    options={(['number', 'sar', 'percent'] as const).map((u) => ({
                      value: u,
                      label: t(`how.unit.${u}`),
                    }))}
                  />
                )}
              </Field>
              <Field label={t('how.directionLabel')}>
                {(p) => (
                  <Select
                    {...p}
                    value={how.direction}
                    onValueChange={(v) => setHow(changeHow(how, { direction: v as How['direction'] }))}
                    options={(['higher', 'lower'] as const).map((d) => ({ value: d, label: t(`how.direction.${d}`) }))}
                  />
                )}
              </Field>
              <Field label={t('how.combineLabel')}>
                {(p) => (
                  <Select
                    {...p}
                    value={how.combine}
                    onValueChange={(v) => setHow(changeHow(how, { combine: v as How['combine'] }))}
                    options={combinesOf(how.unit).map((c) => ({ value: c, label: t(`how.combine.${c}`) }))}
                  />
                )}
              </Field>
            </div>
          ) : null}
          <Field label={t('per')}>
            {(p) => (
              <Select
                {...p}
                value={form.per}
                onValueChange={(v) => setForm({ ...form, per: v === 'year' ? 'year' : 'quarter' })}
                options={[
                  { value: 'quarter', label: t('perQuarter') },
                  { value: 'year', label: t('perYear') },
                ]}
              />
            )}
          </Field>
          <p className="text-sm text-muted" data-kpi-per-says={form.per}>
            {typed && how.combine !== 'sum'
              ? t(form.per === 'year' ? 'perYearSame' : 'perQuarterSame')
              : t(form.per === 'year' ? 'perYearSays' : 'perQuarterSays')}
          </p>
          <div className={`grid gap-3 ${form.per === 'year' ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {periodsOf(form).map((period) => (
              <div key={period} className="flex flex-col gap-3" data-kpi-period-form={period}>
                {!typed ? (
                  <Field
                    label={t('countOf', { period: t(`period.${period}`) })}
                    error={problemOf(period, 'count')}
                    required={period === 'year' ? tc('required') : undefined}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="numeric"
                        className="font-data"
                        value={form.count[period]}
                        onChange={(e) => set('count', period, e.target.value)}
                      />
                    )}
                  </Field>
                ) : null}
                {dealValue || typed ? (
                  <Field
                    label={t(typed ? 'typedOf' : 'valueOf', { period: t(`period.${period}`) })}
                    error={problemOf(period, 'value')}
                    required={typed && period === 'year' ? tc('required') : undefined}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        className="font-data"
                        value={form.value[period]}
                        onChange={(e) => set('value', period, e.target.value)}
                      />
                    )}
                  </Field>
                ) : null}
              </div>
            ))}
          </div>
          {tried && nothing ? (
            <p role="alert" className="text-sm text-danger" data-kpi-nothing>
              {t('problem.nothing')}
            </p>
          ) : null}
        </div>
      </Dialog>

      <ReasonDialog
        open={removing !== null}
        onOpenChange={(o) => {
          if (!o) setRemoving(null);
        }}
        title={removing ? t('removeTitle', { name: name(removing) }) : ''}
        body={t(removing?.source === 'typed' ? 'removeBodyTyped' : 'removeBody')}
        destructive
        words={{
          reason: tc('reason'),
          save: tc('remove'),
          cancel: tc('cancel'),
          reasonRequired: tf('reasonRequired'),
        }}
        onSave={async (reason) => {
          if (!removing) return;
          const k = removing;
          await run(
            t('done.removed', { name: name(k) }),
            () => rpc('kpi_remove', { p_plan: read.plan_id, p_category: k.category_id, p_reason: reason }),
            () => setRemoving(null),
          );
        }}
      />
    </section>
  );
}
