'use client';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { refetchAll } from '@/core/commands/refetch';
import { command } from '@/core/commands/run';
import { undoRequest } from '@/core/commands/undo';
import { rpc } from '@/core/db/rpc';
import type { OrgAnswer } from '@/modules/org/types';
import { nameOf } from '@/modules/org/types';
import { readPeopleMatch } from '@/modules/tasks/pastWork';
import { quickAddOwners } from '@/modules/tasks/rules';
import { Button } from '@/ui/Button';
import { DataState } from '@/ui/DataState';
import { Field } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { Select } from '@/ui/Select';
import { PastWorkGrid, type PastWorkLabels } from '@/ui/grid/PastWorkGrid';
import type { BackfillRequest } from '@/ui/grid/rows';
import type { SourceReport } from '@/ui/grid/source';
import { usePastWorkWords } from '@/ui/grid/words';
import {
  choicesOf,
  heldKeysOf,
  mayRepeatOf,
  rowRefused,
  valueKindsOf,
  type HeldKeyRow,
  type MayRepeat,
} from '../backfill';
import type { Category } from '../types';
import { useCommandWords } from './words';

/**
 * Past work on Achievements (Landing 95, V780): builder C's grid in its achievements mode, saving through
 * api.backfill_achievements as one request with one Undo. The categories are those of the report's year (V370), so
 * picking a 2025 report reads the 2025 plan; a year with no plan says so, and an admin opens it here (V380). Naming
 * whose work a row is needs Full on Achievements (V373); everyone else pastes their own. Someone in no team picks one
 * person for the rows that name none (V605 (4)).
 */
export function PastAchievements({
  categories: first,
  year: firstYear,
  org,
}: {
  /** The plan's categories of `year`, in the person's own department; null when the read did not answer. */
  categories: Category[] | null;
  year: number;
  org: OrgAnswer | null;
}) {
  const t = useTranslations('pages.achievements');
  const tc = useTranslations();
  const locale = useLocale() === 'ar' ? 'ar' : 'en';
  const me = useMe();
  const words = useCommandWords();
  const shared = usePastWorkWords();
  const forOthers = me.levels.kpis === 'full';
  const owners = quickAddOwners(me.person.team_id, org?.people ?? []);
  const ownerNeeded = forOthers && !owners.offerDefault;
  const ownerOptions = owners.people
    .map((p) => ({ value: p.id, label: nameOf(p, locale) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const [owner, setOwner] = useState<{ id: string; name: string } | null>(null);
  const [categories, setCategories] = useState(first ?? []);
  const [year, setYear] = useState(firstYear);
  const [repeats, setRepeats] = useState<MayRepeat[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(first === null);

  // The department whose plan the rows go into: the person's own, else the one of the person picked for the rows.
  const departmentOf = (personId: string | undefined) =>
    org?.people.find((p) => p.id === personId)?.department_id ?? null;
  const department = me.person.department_id || departmentOf(owner?.id);
  const departmentName = (() => {
    const d = org?.departments.find((x) => x.id === department);
    return d ? (locale === 'ar' && d.name_ar ? d.name_ar : d.name_en) : '';
  })();

  // Only the last question's answer is kept: a slow answer for another year never replaces it.
  const asked = useRef(0);
  const wantedYear = useRef(firstYear);
  const load = useCallback(async (y: number, dept: string | null) => {
    const mine = ++asked.current;
    wantedYear.current = y;
    const rows = dept
      ? ((await rpc('achievement_categories', { p_year: y, p_department: dept }).catch(() => null)) as unknown)
      : [];
    if (mine !== asked.current) return;
    // a read that did not answer is not a year without a plan: it says so, and offers to read again
    setFailed(rows === null);
    setCategories((rows ?? []) as Category[]);
    setYear(y);
  }, []);
  const onSourceChange = (source: SourceReport) => {
    const y = Number(source.period.slice(0, 4));
    if (y !== wantedYear.current) void load(y, department);
  };
  const pickOwner = (id: string) => {
    setOwner({ id, name: ownerOptions.find((o) => o.value === id)?.label ?? '' });
    if (!me.person.department_id && departmentOf(id) !== department) void load(wantedYear.current, departmentOf(id));
  };
  const openPlan = async () => {
    setBusy(true);
    await command(
      words(t('plan.opened', { year })),
      () =>
        rpc('plan_open', { p_department: department!, p_year: year }) as Promise<{
          id: string;
          request_id?: string | null;
        }>,
      { after: () => load(year, department), afterUndo: () => load(year, department) },
    );
    setBusy(false);
  };

  const labels: PastWorkLabels = useMemo(
    () => ({
      ...shared,
      fields: { ...shared.fields, title: t('fields.title'), kind: t('fields.category'), value: t('past.value') },
      ready: t('marks.backfilled'),
      problems: { ...shared.problems, kind_missing: t('past.kindMissing'), kind_unknown: t('past.kindUnknown') },
    }),
    [shared, t],
  );
  const choices = useMemo(() => choicesOf(categories), [categories]);
  const valueKinds = useMemo(() => valueKindsOf(categories), [categories]);

  const resolveOrganisations = useCallback(
    async (names: string[]) => readPeopleMatch(await rpc('partner_names_match', { p_names: names })),
    [],
  );
  const resolvePeople = useCallback(
    async (names: string[]) => readPeopleMatch(await rpc('people_match', { p_names: names })),
    [],
  );
  const savedKeys = useCallback(
    async (keys: string[]) =>
      heldKeysOf((await rpc('backfill_achievement_keys_held', { p_keys: keys })) as unknown as HeldKeyRow[]),
    [],
  );
  const save = useCallback(async (request: BackfillRequest) => {
    const r = (await rpc('backfill_achievements', { p_request: request as never })) as unknown as
      ({ request_id?: string | null } & NonNullable<Parameters<typeof mayRepeatOf>[0]>) | null;
    setRepeats(mayRepeatOf(r, request.rows));
    refetchAll();
    return { requestId: r?.request_id ?? null };
  }, []);
  const undo = useCallback(async (requestId: string) => {
    await undoRequest(requestId);
    setRepeats([]);
    refetchAll();
  }, []);
  // The database refuses a whole paste for one row: say which line of the sheet it is, and why.
  const failedSaying = useCallback(
    (e: unknown, lineOf: (row: number) => number | null) => {
      const r = rowRefused(e);
      if (!r) return null;
      const why = [`pages.achievements.errors.${r.key}`, `errors.${r.key}`].find((k) => tc.has(k));
      if (!why) return null;
      const line = r.row === null ? null : lineOf(r.row);
      const said = tc(why, { detail: r.detail });
      return line === null ? said : t('past.atLine', { line, why: said });
    },
    [t, tc],
  );

  const noDepartment = !department && !ownerNeeded;
  return (
    <section className="flex min-w-0 flex-col gap-4" data-past-achievements>
      <PageHeader crumbs={[{ label: t('title'), href: '/kpis/achievements' }]} title={t('past.title')} />
      {noDepartment ? (
        <p className="text-text" data-past-no-department>
          {t('plan.noDepartment')}
        </p>
      ) : (
        <>
          {ownerNeeded ? (
            <div data-past-owner>
              <Field label={tc('pages.tasks.past.ownerFor')} className="max-w-sm">
                {(p) => (
                  <Select
                    id={p.id}
                    value={owner?.id ?? ''}
                    placeholder={tc('pages.tasks.add.owner_required')}
                    onValueChange={pickOwner}
                    options={ownerOptions}
                  />
                )}
              </Field>
            </div>
          ) : null}
          {failed ? (
            <DataState
              kind="failed"
              message={tc('state.failed', { what: t('past.categories') })}
              onRetry={() => void load(year, department)}
              retryLabel={tc('common.tryAgain')}
            />
          ) : department && !categories.length ? (
            <div
              className="flex flex-col items-start gap-2 rounded-lg border border-border bg-raised p-4"
              data-no-categories={year}
            >
              <p className="text-text">{t('plan.none', { department: departmentName, year })}</p>
              {me.levels['settings.performance'] === 'full' ? (
                <Button variant="primary" loading={busy} disabled={busy} onClick={() => void openPlan()}>
                  {t('plan.open', { year })}
                </Button>
              ) : (
                <p className="text-sm text-muted">{t('plan.askAdmin')}</p>
              )}
            </div>
          ) : null}
          <PastWorkGrid
            mode="achievements"
            choices={choices}
            valueKinds={valueKinds}
            lang={locale}
            labels={labels}
            onSourceChange={onSourceChange}
            resolveOrganisations={resolveOrganisations}
            resolvePeople={forOthers ? resolvePeople : undefined}
            savedKeys={savedKeys}
            save={save}
            undo={undo}
            ownerNeeded={ownerNeeded}
            fallbackOwner={owner}
            failedSaying={failedSaying}
          />
          {repeats.length ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-raised p-4" data-past-repeats>
              <h2 className="font-medium text-strong">{t('repeat.title')}</h2>
              <ul className="flex flex-col divide-y divide-border">
                {repeats.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <Link href={`/kpis/achievements/${r.id}`} className="min-w-0 break-words text-accent-ink underline">
                      <bdi>{r.title}</bdi>
                    </Link>
                    <Link
                      href={`/kpis/achievements/${r.earlier.id}`}
                      className="font-data text-sm text-accent-ink underline"
                    >
                      {r.earlier.number}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
