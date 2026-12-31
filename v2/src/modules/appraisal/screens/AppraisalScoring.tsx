'use client';
import { Download, Play, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatNumber } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { Button, buttonVariants } from '@/ui/Button';
import { StatusChip, type Tone } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Avatar } from '@/ui/Avatar';
import { Confirm } from '@/ui/Confirm';
import {
  shownSteps,
  startSteps,
  stepTitle,
  gapOf,
  gradeCounts,
  hrCsv,
  settled,
  stepCounts,
  type Home,
  type HrRow,
  type ListRow,
  type Startable,
  type Step,
} from '../scoring';
import { AppraisalHeader } from './AppraisalHeader';

export const STEP_TONE: Record<Step, Tone> = {
  draft: 'neutral',
  self: 'info',
  manager_review: 'info',
  calibration: 'warning',
  acknowledged: 'success',
  locked: 'neutral',
};

/**
 * The appraisal's Scoring tab (Landing 62c; V668, V667; the look is the Session 2 board 16): the cycle and its section
 * weights; the reader's own appraisal; the appraisals they lead — their direct reports', or everyone's for an admin —
 * side by side, which is the calibration view (each person's own score, the manager's, the gap, the grade), filtered
 * by step; the people not started yet, each with Start or, when they have no manager, the plain reason and where to
 * set one; and the HR file of the locked ones (V515). The database decides who is listed and which scores each reader
 * is shown; this page draws what it was given.
 */
export function AppraisalScoring({
  home,
  cycle,
  me,
}: {
  home: Home;
  cycle: string;
  /** Who is reading: the header names them when they lead nobody. */
  me: { full_name_en: string; full_name_ar: string | null };
}) {
  const t = useTranslations('pages.appraisal');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords();
  const [ask, setAsk] = useState<Startable | null>(null);
  const [only, setOnly] = useState<Step | 'all'>('all');
  const [busy, setBusy] = useState(false);
  /** How many people in the file just downloaded have no HR number (V750): HR cannot match their row by it. */
  const [file, setFile] = useState({ cycle: '', missing: 0 });
  const noNumber = file.cycle === cycle ? file.missing : 0;

  const name = (en: string, ar: string | null) => (locale === 'ar' && ar) || en;
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const pct = (n: number | null) => (n === null ? '—' : `${num(n)}%`);
  const here = home.cycles.find((c) => c.id === cycle) ?? null;
  const steps = here?.steps ?? startSteps((s) => t(`step.${s}`));
  const rows = home.appraisals.filter((a) => a.cycle_id === cycle);
  const mine = rows.find((a) => a.mine) ?? null;
  const led = rows.filter((a) => !a.mine);
  const waiting = home.startable.filter((s) => s.cycle_id === cycle);
  const locked = rows.filter((a) => a.step === 'locked');
  const grades = gradeCounts(led);
  const counts = stepCounts(led);
  const listed = only === 'all' ? led : led.filter((r) => r.step === only);
  const leads = led.length > 0 || waiting.length > 0 || home.admin;
  const weightSum = (here?.sections ?? []).reduce((sum, x) => sum + x.weight, 0);

  const start = async () => {
    if (!ask || !here) return;
    setBusy(true);
    const made = await command(
      words(t('started')),
      async () => {
        // no Undo on a start: taking an appraisal back is not a step the appraisal has (V667)
        const r = (await rpc('appraisal_start', { p_cycle: here.id, p_person: ask.person_id })) as {
          id: string;
        } | null;
        return r ? { id: r.id, request_id: null } : null;
      },
      {
        after: (r) => {
          setAsk(null);
          const id = (r as { id?: string } | null)?.id;
          if (id) router.push(`/appraisal/${id}`);
          else router.refresh();
        },
      },
    );
    if (!made) setBusy(false);
  };

  const download = async () => {
    if (!here) return;
    setBusy(true);
    await command(words(t('exported')), async () => {
      const out = (await rpc('appraisal_hr_export', { p_cycle: here.id })) as unknown as HrRow[];
      setFile({ cycle: here.id, missing: (out ?? []).filter((r) => !r.hr_number).length });
      const csv = hrCsv(out ?? [], {
        number: t('hr.number'),
        name: t('hr.name'),
        nameAr: t('hr.nameAr'),
        cycle: t('cycle'),
        final: t('hr.final'),
        grade: t('grade'),
        locked: t('hr.locked'),
        evidence: t('hr.evidence'),
      });
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `appraisal-${here.name}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return null;
    });
    setBusy(false);
  };

  const stepChip = (r: ListRow) => (
    <StatusChip tone={STEP_TONE[r.step]}>
      <span data-appraisal-step-chip={r.step}>{stepTitle(steps, r.step, locale)}</span>
    </StatusChip>
  );
  const open = (r: ListRow, label: string) => (
    <Link
      href={`/appraisal/${r.id}`}
      className={cn(buttonVariants({ size: 'sm' }), 'max-sm:h-11')}
      data-appraisal-open={r.id}
      aria-label={`${label}: ${name(r.person_en, r.person_ar)}`}
    >
      {label}
    </Link>
  );
  const who = (en: string, ar: string | null) => (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar person={{ displayName: name(en, ar) }} size="md" decorative />
      <span className="min-w-0 font-medium text-strong [overflow-wrap:anywhere]">{name(en, ar)}</span>
    </span>
  );
  const gapText = (gap: number | null) =>
    gap === null ? '—' : formatNumber(gap, locale, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  // a person not started: Start when they have a manager; the plain reason, and where to set one, when they have none
  const waitingAct = (s: Startable) =>
    s.has_manager ? (
      <Button
        size="sm"
        className="max-sm:h-11"
        onClick={() => setAsk(s)}
        data-appraisal-start={s.person_id}
        aria-label={`${t('startOne')}: ${name(s.person_en, s.person_ar)}`}
      >
        <Play aria-hidden="true" />
        {t('startOne')}
      </Button>
    ) : (
      <Link
        href={`/people/${s.person_id}`}
        className={cn(buttonVariants({ size: 'sm' }), 'max-sm:h-11')}
        data-appraisal-set-manager={s.person_id}
        aria-label={`${t('setManager')}: ${name(s.person_en, s.person_ar)}`}
      >
        {t('setManager')}
      </Link>
    );
  const noManager = (s: Startable) => (
    <span className="flex min-w-0 items-start gap-2 text-sm text-danger" data-appraisal-no-manager={s.person_id}>
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="[overflow-wrap:anywhere]">{t('noManager', { person: name(s.person_en, s.person_ar) })}</span>
    </span>
  );

  return (
    <>
      <AppraisalHeader
        tab="scoring"
        who={leads ? t(home.admin ? 'everyone' : 'team') : name(me.full_name_en, me.full_name_ar)}
        cycle={here ? { name: here.name, from: here.starts_on, to: here.ends_on } : null}
        cycles={home.cycles.map((c) => ({
          key: c.id,
          name: c.name,
          href: `/appraisal/scoring?cycle=${c.id}`,
          on: c.id === cycle,
        }))}
      />

      {!here ? (
        <DataState
          kind="empty"
          message={t('noCycle')}
          action={
            home.admin ? (
              <Link
                href="/appraisal/setup"
                className={cn(buttonVariants({ variant: 'primary' }), 'max-sm:h-11')}
                data-appraisal-open-setup
              >
                {t('setup.openCycle')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {here.sections.length > 0 ? (
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-raised px-4 py-3 shadow-1"
              data-appraisal-weights
            >
              <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0 text-muted" />
              <span className="text-[15px] font-medium text-strong">{t('sectionWeights')}</span>
              {here.sections.map((x) => (
                <span
                  key={x.code}
                  className="rounded-pill border border-border-strong px-2.5 py-0.5 text-sm text-strong"
                  data-section-weight={x.code}
                >
                  {locale === 'ar' ? x.title_ar : x.title_en}{' '}
                  <span className="font-data">{num(weightSum > 0 ? (x.weight / weightSum) * 100 : 0)}%</span>
                </span>
              ))}
              <span className="text-sm text-muted">
                {t('passMark')} <span className="font-data text-strong">{pct(here.pass_mark)}</span>
              </span>
              {home.admin ? (
                <Link
                  href="/appraisal/setup"
                  className={cn(buttonVariants({ size: 'sm' }), 'ms-auto max-sm:h-11')}
                  data-appraisal-edit-setup
                >
                  {tc('common.edit')}
                </Link>
              ) : null}
            </div>
          ) : null}

          <section aria-labelledby="appraisal-mine" className="flex flex-col gap-3" data-appraisal-mine>
            <h2 id="appraisal-mine" className="font-display text-lg font-semibold">
              {t('mine')}
            </h2>
            {mine ? (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-border bg-raised p-4 shadow-1">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {stepChip(mine)}
                  <span className="text-sm text-muted">
                    {t('evaluator')}: <span className="text-strong">{name(mine.evaluator_en, mine.evaluator_ar)}</span>
                  </span>
                  <span className="text-sm text-muted">
                    {t('selfScore')}: <span className="font-data text-strong">{pct(settled(mine).self)}</span>
                  </span>
                  {mine.manager_pct !== null ? (
                    <span className="text-sm text-muted">
                      {t('managerScore')}:{' '}
                      <span className="font-data text-strong">
                        {pct(settled(mine).manager)}
                        {settled(mine).grade ? (
                          <>
                            {' · '}
                            <bdi>{settled(mine).grade}</bdi>
                          </>
                        ) : null}
                      </span>
                    </span>
                  ) : null}
                </div>
                {open(mine, t('open'))}
              </div>
            ) : home.me_has_manager ? (
              <DataState kind="empty" message={t('mineNone')} />
            ) : (
              <p
                className="flex items-start gap-2 rounded-xl border border-border bg-raised p-4 text-base text-strong"
                data-appraisal-me-no-manager
              >
                <TriangleAlert aria-hidden="true" className="mt-1 size-4 shrink-0 text-danger" />
                {t('meNoManager')}
              </p>
            )}
          </section>

          {leads ? (
            <section aria-labelledby="appraisal-led" className="flex flex-col gap-3" data-appraisal-led>
              <h2 id="appraisal-led" className="font-display text-lg font-semibold">
                {home.admin ? t('everyone') : t('team')}
              </h2>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="flex flex-wrap gap-1 rounded-xl border border-border bg-raised p-1 shadow-1"
                  role="group"
                  aria-label={t('filterStep')}
                  data-appraisal-filter
                >
                  {(
                    [
                      'all',
                      ...shownSteps(
                        steps,
                        led.map((r) => r.step),
                      ).map((s) => s.step),
                    ] as const
                  ).map((s) => {
                    const on = only === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setOnly(s)}
                        className={cn(
                          'flex min-h-9 items-center gap-2 rounded-pill px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-focus max-sm:min-h-11',
                          on ? 'bg-primary font-semibold text-on-primary' : 'text-strong hover:bg-pressed',
                        )}
                        data-appraisal-only={s}
                      >
                        {s === 'all' ? t('all') : stepTitle(steps, s, locale)}
                        <span className="font-data">{num(s === 'all' ? led.length : counts[s])}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {locked.length === 0 ? <span className="text-sm text-muted">{t('noneLocked')}</span> : null}
                  {noNumber > 0 ? (
                    <span className="text-sm text-danger" role="status" data-hr-missing={noNumber}>
                      {t('hrMissing', { count: noNumber })}
                    </span>
                  ) : null}
                  <Button
                    variant="primary"
                    onClick={() => void download()}
                    disabled={busy || locked.length === 0}
                    data-appraisal-export
                  >
                    <Download aria-hidden="true" />
                    {t('exportLocked')}
                    <span className="font-data">{num(locked.length)}</span>
                  </Button>
                </div>
              </div>
              {grades.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2" data-appraisal-grades>
                  <span className="text-sm text-muted">{t('grade')}</span>
                  {grades.map((g) => (
                    <StatusChip key={g.grade} tone="neutral">
                      <bdi>{g.grade}</bdi> · {num(g.count)}
                    </StatusChip>
                  ))}
                </div>
              ) : null}
              {led.length === 0 && waiting.length === 0 ? (
                <DataState kind="empty" message={t('noneYet', { cycle: here.name })} />
              ) : (
                <>
                  <div className="overflow-x-auto rounded-xl border border-border bg-raised shadow-1 max-sm:hidden">
                    <table className="w-full min-w-[680px] text-start text-sm" data-appraisal-table>
                      <thead className="text-muted">
                        <tr>
                          <th className="px-5 py-3 text-start font-medium">{t('person')}</th>
                          <th className="p-3 text-start font-medium">{t('stepWord')}</th>
                          <th className="p-3 text-end font-medium">{t('selfColumn')}</th>
                          <th className="p-3 text-end font-medium">{t('managerColumn')}</th>
                          <th className="p-3 text-end font-medium">{t('gap')}</th>
                          <th className="p-3 text-start font-medium">{t('grade')}</th>
                          <th className="p-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border border-t border-border">
                        {listed.map((r) => {
                          const got = settled(r);
                          return (
                            <tr key={r.id} data-appraisal-row={r.id} data-step={r.step}>
                              <td className="px-5 py-3">{who(r.person_en, r.person_ar)}</td>
                              <td className="p-3">{stepChip(r)}</td>
                              <td className="p-3 text-end font-data text-[15px]" data-self-pct>
                                {pct(got.self)}
                              </td>
                              <td className="p-3 text-end font-data text-[15px]" data-manager-pct>
                                {pct(got.manager)}
                              </td>
                              <td className="p-3 text-end font-data" data-gap>
                                {gapText(gapOf(got))}
                              </td>
                              <td className="p-3" data-grade>
                                {got.grade ? (
                                  <StatusChip tone="success">
                                    <bdi>{got.grade}</bdi>
                                  </StatusChip>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="p-3 text-end">{open(r, t('open'))}</td>
                            </tr>
                          );
                        })}
                        {listed.length === 0 && led.length > 0 ? (
                          <tr>
                            <td colSpan={7} className="px-5 py-4 text-muted">
                              {t('noneAtStep')}
                            </td>
                          </tr>
                        ) : null}
                        {only === 'all'
                          ? waiting.map((s) => (
                              <tr key={s.person_id} data-appraisal-waiting={s.person_id}>
                                <td className="px-5 py-3">{who(s.person_en, s.person_ar)}</td>
                                <td className="p-3">
                                  <StatusChip tone="neutral">{t('notStarted')}</StatusChip>
                                </td>
                                <td className="p-3" colSpan={4}>
                                  {s.has_manager ? null : noManager(s)}
                                </td>
                                <td className="p-3 text-end">{waitingAct(s)}</td>
                              </tr>
                            ))
                          : null}
                      </tbody>
                    </table>
                  </div>
                  <ul className="flex flex-col gap-3 sm:hidden" data-appraisal-cards>
                    {listed.map((r) => {
                      const got = settled(r);
                      return (
                        <li
                          key={r.id}
                          className="flex flex-col gap-3 rounded-xl border border-border bg-raised p-4 shadow-1"
                          data-appraisal-card={r.id}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {who(r.person_en, r.person_ar)}
                            {stepChip(r)}
                          </div>
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                            <dt className="text-muted">{t('selfColumn')}</dt>
                            <dd className="text-end font-data">{pct(got.self)}</dd>
                            <dt className="text-muted">{t('managerColumn')}</dt>
                            <dd className="text-end font-data">{pct(got.manager)}</dd>
                            <dt className="text-muted">{t('gap')}</dt>
                            <dd className="text-end font-data">{gapText(gapOf(got))}</dd>
                            <dt className="text-muted">{t('grade')}</dt>
                            <dd className="text-end" data-card-grade>
                              {got.grade ? <bdi>{got.grade}</bdi> : '—'}
                            </dd>
                          </dl>
                          {open(r, t('open'))}
                        </li>
                      );
                    })}
                    {listed.length === 0 && led.length > 0 ? <li className="text-muted">{t('noneAtStep')}</li> : null}
                    {only === 'all'
                      ? waiting.map((s) => (
                          <li
                            key={s.person_id}
                            className="flex flex-col gap-3 rounded-xl border border-border bg-raised p-4 shadow-1"
                            data-appraisal-waiting-card={s.person_id}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {who(s.person_en, s.person_ar)}
                              <StatusChip tone="neutral">{t('notStarted')}</StatusChip>
                            </div>
                            {s.has_manager ? null : noManager(s)}
                            {waitingAct(s)}
                          </li>
                        ))
                      : null}
                  </ul>
                </>
              )}
            </section>
          ) : null}
        </>
      )}

      <Confirm
        open={ask !== null}
        onOpenChange={(o) => !o && setAsk(null)}
        title={ask ? t('startAsk', { person: name(ask.person_en, ask.person_ar), cycle: here?.name ?? '' }) : ''}
        body={t('askBody.start')}
        cancelLabel={tc('common.cancel')}
        confirmLabel={t('startOne')}
        focus="confirm"
        busy={busy}
        onConfirm={() => start()}
      />
    </>
  );
}
