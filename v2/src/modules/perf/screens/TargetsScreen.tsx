'use client';
import Link from 'next/link';
import { START_RULES } from '@/core/settings/rules';
import { useRules } from '@/core/settings/app-flags';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { useWords } from '@/modules/partners/screens/record/words';
import type { OrgDepartment } from '@/modules/org/types';
import { nearestPlan } from '@/modules/perf/kpis';
import { planTitle, type PlanRow } from '@/modules/perf/types';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { entityRoute } from '@/ui/entity-route';

const statusTone: Record<string, 'success' | 'neutral' | 'info'> = {
  active: 'success',
  draft: 'info',
  closed: 'neutral',
};

/**
 * The years a department has no plan for, newest first: the only years a plan may be opened for (perf.plan_open) — from
 * the first year set in Settings to next year.
 */
export function freeYearsOf(
  plans: PlanRow[],
  department: string,
  year: number,
  first: number = START_RULES.first_year,
): number[] {
  const held = new Set(plans.filter((p) => p.department_id === department).map((p) => p.year));
  const out: number[] = [];
  for (let y = year + 1; y >= first; y--) if (!held.has(y)) out.push(y);
  return out;
}

/**
 * What the plan dialog starts on: the first department with a year free, and this year if it is free, else its newest free
 * year. A department with no year free starts with no year — never a taken one, which the database would refuse.
 */
export function startingChoice(
  plans: PlanRow[],
  live: OrgDepartment[],
  year: number,
  first_year: number = START_RULES.first_year,
): { dept: string; year: string } {
  const first = live.find((d) => freeYearsOf(plans, d.id, year, first_year).length) ?? live[0];
  if (!first) return { dept: '', year: '' };
  const free = freeYearsOf(plans, first.id, year, first_year);
  return { dept: first.id, year: free.length ? String(free.includes(year) ? year : free[0]) : '' };
}

/** The dialog's two fixed starts, beside "a copy of" each plan: the starting categories, and nothing at all. */
const START_SEED = 'seed';
const START_BLANK = 'blank';

/**
 * What a new plan is offered to start from (Landing 62e, V670), the first being the one the dialog opens on: a copy of
 * the department's own nearest plan when it has one, else the starting categories; then a copy of any other plan the
 * reader sees; and always blank.
 */
export function startsOf(plans: PlanRow[], department: string, year: number): string[] {
  const near = nearestPlan(plans, department, year);
  const others = plans.filter((p) => p.id !== near?.id);
  return [...(near ? [near.id] : [START_SEED]), ...others.map((p) => p.id), START_BLANK];
}

/**
 * Settings → Targets: the plans that are open, newest year first, and the one door to open another — a department, a
 * year it has no plan for, and what the plan starts from: a copy of a plan (its categories; its targets and who is
 * Responsible when ticked) or blank. Admins only, like all of Settings; the database refuses anyone else.
 */
export function TargetsScreen({
  plans,
  departments,
  year,
}: {
  plans: PlanRow[];
  departments: OrgDepartment[];
  /** Riyadh's year today. */
  year: number;
}) {
  const firstYear = useRules().first_year;
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const words = useWords();
  const router = useRouter();
  const name = (d: { name_en: string; name_ar: string | null }) =>
    locale === 'ar' && d.name_ar ? d.name_ar : d.name_en;
  const live = departments.filter((d) => d.active);
  const byId = new Map(departments.map((d) => [d.id, d]));
  const [open, setOpen] = useState(false);
  const [dept, setDept] = useState('');
  const [chosenYear, setChosenYear] = useState('');
  const [from, setFrom] = useState(START_BLANK);
  const [withTargets, setWithTargets] = useState(false);
  const [withResponsibles, setWithResponsibles] = useState(false);
  const [planName, setPlanName] = useState('');
  const [busy, setBusy] = useState(false);

  // under a plan's name: what the name does not already say (a plan is named "Department Year" unless it was renamed),
  // then its categories; each part keeps its own direction, so a Latin name never scrambles an Arabic line
  const detail = (p: PlanRow): string[] => {
    const d = byId.get(p.department_id);
    const dn = d ? name(d) : '—';
    const out: string[] = [];
    if (!title(p).includes(dn)) out.push(dn);
    if (!title(p).includes(String(p.year))) out.push(String(p.year));
    out.push(t('settings.targets.categories', { count: p.categories }));
    return out;
  };
  // a plan is named "Department Year" in English when it is opened; until someone renames it, it reads in the page's language
  const title = (p: PlanRow): string => planTitle(p, departments, locale);
  const freeYears = (department: string) => freeYearsOf(plans, department, year, firstYear);
  // Open a plan is greyed while there is nothing to open — no department, or every department has every year — and says why
  const anyFree = live.some((d) => freeYears(d.id).length > 0);
  const start = () => {
    const first = startingChoice(plans, live, year, firstYear);
    setDept(first.dept);
    setChosenYear(first.year);
    setFrom(
      first.dept && first.year ? (startsOf(plans, first.dept, Number(first.year))[0] ?? START_BLANK) : START_BLANK,
    );
    setWithTargets(false);
    setWithResponsibles(false);
    setPlanName('');
    setOpen(true);
  };
  const starts = dept && chosenYear ? startsOf(plans, dept, Number(chosenYear)) : [];
  const copying = from !== START_SEED && from !== START_BLANK;
  const startLabel = (v: string) => {
    if (v === START_SEED) return t('settings.targets.start.seed');
    if (v === START_BLANK) return t('settings.targets.start.blank');
    const p = plans.find((x) => x.id === v);
    return p ? t('settings.targets.start.copy', { name: title(p) }) : v;
  };
  const years = dept ? freeYears(dept) : [];
  const save = async () => {
    setBusy(true);
    await command(
      words(t('pages.achievements.plan.opened', { year: chosenYear })),
      () =>
        (from === START_SEED
          ? rpc('plan_open', {
              p_department: dept,
              p_year: Number(chosenYear),
              ...(planName.trim() ? { p_name: planName.trim() } : {}),
            })
          : rpc('plan_add', {
              p_department: dept,
              p_year: Number(chosenYear),
              p_name: (planName.trim() || null) as never,
              p_from: (copying ? from : null) as never,
              p_with: (copying ? { targets: withTargets, responsibles: withResponsibles } : {}) as never,
            })) as Promise<{ id: string; request_id?: string | null }>,
      {
        after: () => {
          setOpen(false);
          router.refresh();
        },
      },
    );
    setBusy(false);
  };

  return (
    <section className="flex flex-col gap-4" data-targets>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {anyFree ? null : (
          <p className="text-sm text-muted" data-plan-open-why>
            {live.length ? t('settings.targets.everyDepartmentEveryYear') : t('settings.targets.noDepartment')}
          </p>
        )}
        <Button variant="primary" onClick={start} disabled={!anyFree} data-plan-open>
          {t('settings.targets.openPlan')}
        </Button>
      </div>
      {plans.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-raised" data-plans>
          {plans.map((p) => (
            <li key={p.id} className="flex flex-col gap-0.5 px-4 py-3 [overflow-wrap:anywhere]" data-plan-row={p.id}>
              {/* FIX-23: a plan row opens its targets screen (the row was dead — no handler, no route). */}
              <Link href={entityRoute('plan', p.id) ?? '/settings/performance'} className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium hover:underline">{title(p)}</span>
                  {statusTone[p.status] ? (
                    <span data-plan-row-status={p.status}>
                      <StatusChip tone={statusTone[p.status]!}>{t(`settings.targets.status.${p.status}`)}</StatusChip>
                    </span>
                  ) : null}
                  {typeof p.kpis === 'number' ? (
                    <span className="text-sm text-muted" data-plan-row-kpis={p.kpis}>
                      {t('settings.targets.kpiCount', { count: p.kpis })}
                    </span>
                  ) : null}
                </span>
                <span className="text-sm text-muted">
                  {detail(p).map((part, i, all) => (
                    <Fragment key={i}>
                      <bdi>{part}</bdi>
                      {i < all.length - 1 ? ' · ' : null}
                    </Fragment>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <DataState kind="empty" message={t('settings.targets.none')} />
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('settings.targets.openPlan')}
        size="sm"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!dept || !chosenYear}
              loading={busy}
              onClick={() => void save()}
              data-plan-save
            >
              {t('settings.targets.open')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4" data-plan-form>
          <Field label={t('settings.people.department')}>
            {(p) => (
              <Select
                {...p}
                value={dept}
                onValueChange={(v) => {
                  setDept(v);
                  const free = freeYears(v);
                  const y = free.includes(year) ? year : free[0];
                  setChosenYear(String(y ?? ''));
                  setFrom(y ? (startsOf(plans, v, y)[0] ?? START_BLANK) : START_BLANK);
                }}
                options={live.map((d) => ({ value: d.id, label: name(d) }))}
              />
            )}
          </Field>
          <Field label={t('settings.targets.year')}>
            {(p) => (
              <Select
                {...p}
                value={chosenYear}
                onValueChange={(v) => {
                  setChosenYear(v);
                  setFrom(startsOf(plans, dept, Number(v))[0] ?? START_BLANK);
                }}
                options={years.map((y) => ({ value: String(y), label: String(y) }))}
              />
            )}
          </Field>
          {starts.length ? (
            <>
              <Field label={t('settings.targets.start.label')}>
                {(p) => (
                  <Select
                    {...p}
                    value={from}
                    onValueChange={setFrom}
                    options={starts.map((v) => ({ value: v, label: startLabel(v) }))}
                  />
                )}
              </Field>
              <p className="text-sm text-muted" data-plan-start-says={copying ? 'copy' : from}>
                {t(`settings.targets.start.says.${copying ? 'copy' : from}`)}
              </p>
              {copying ? (
                <div className="flex flex-col gap-2" data-plan-start-with>
                  <Checkbox
                    checked={withTargets}
                    onCheckedChange={setWithTargets}
                    label={t('settings.targets.start.withTargets')}
                  />
                  <Checkbox
                    checked={withResponsibles}
                    onCheckedChange={setWithResponsibles}
                    label={t('settings.targets.start.withResponsibles')}
                  />
                </div>
              ) : null}
              <Field label={t('settings.targets.start.name')}>
                {(p) => <Input {...p} maxLength={200} value={planName} onChange={(e) => setPlanName(e.target.value)} />}
              </Field>
            </>
          ) : null}
          {dept && !years.length ? (
            <p className="text-sm text-muted" data-plan-no-year>
              {t('settings.targets.everyYear')}
            </p>
          ) : null}
        </div>
      </Dialog>
    </section>
  );
}
