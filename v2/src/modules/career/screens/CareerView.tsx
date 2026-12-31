'use client';
import { LineChart, Link2, Lock, Star } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { AppraisalBanner } from '@/modules/appraisal/screens/AppraisalBanner';
import { buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Select } from '@/ui/Select';
import { Tabs } from '@/ui/Tabs';
import type { CareerBlock, CareerCycle, CareerPerson, CareerView as View, CompanyKpi, Strength } from '../types';

const LINK = 'text-link underline underline-offset-[3px]';

/** A figure with its unit: "86%", "12 visits". */
function useFigures() {
  const locale = useLocale() as 'en' | 'ar';
  const t = useTranslations('common');
  const n = (x: number) => formatNumber(x, locale);
  // the money unit is kept as its code; the screen writes the language's own word
  const word = (unit: string) => (unit === 'SAR' ? t('sar') : unit);
  return {
    locale,
    n,
    pct: (x: number) => `${n(x)}%`,
    withUnit: (x: number, unit: string | null) => (unit === '%' ? `${n(x)}%` : unit ? `${n(x)} ${word(unit)}` : n(x)),
  };
}

/**
 * The Career view (Landing 75, V673; boards 25 and 26): one person's cycles with their result, the company KPIs of each,
 * and the strength points beside them. Read by the person, their direct manager and admins; the database decides. It
 * draws what it was given and changes nothing.
 */
export function CareerView({ view }: { view: View }) {
  const t = useTranslations('pages.career');
  const tc = useTranslations();
  const router = useRouter();
  const { locale } = useFigures();
  const name = (p: CareerPerson) => (locale === 'ar' && p.full_name_ar) || p.full_name_en;
  const draw = (b: CareerBlock, i: number) => {
    const title = locale === 'ar' ? b.title_ar : b.title_en;
    if (b.type === 'cycles')
      return <Cycles key={i} title={title} cycles={view.cycles.slice(0, b.rows)} person={view.person.id} />;
    if (b.type === 'company_kpis') return <CompanyKpis key={i} title={title} block={b} cycles={view.cycles} />;
    return <Strengths key={i} title={title} rows={(view.strengths ?? []).slice(0, b.rows)} of={view.strengths_cycle} />;
  };
  const side = view.blocks.filter((b) => b.type === 'strengths');
  const main = view.blocks.filter((b) => b.type !== 'strengths');
  return (
    <>
      <AppraisalBanner
        eyebrow={tc('nav.career')}
        title={name(view.person)}
        sub={t('onRecord', { count: view.cycles_on_record })}
      >
        <div className="flex flex-col items-start gap-2">
          {view.can_edit ? (
            <Link
              href="/settings/performance#setting-career.view"
              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'max-sm:h-11')}
              data-career-edit
            >
              {t('change')}
            </Link>
          ) : null}
          <span className="inline-flex h-6 items-center gap-1.5 rounded-pill bg-raised px-2.5 text-xs font-semibold text-strong">
            <Lock aria-hidden="true" className="size-3.5" />
            {t('private')}
          </span>
          <span className="text-sm" data-career-readers>
            {view.person.me ? t('readersMe') : t('readersOther')}
          </span>
        </div>
      </AppraisalBanner>
      {view.people.length > 1 ? (
        <div className="flex items-center gap-2" data-career-people>
          <span className="text-sm text-muted">{t('person')}</span>
          <Select
            className="w-60 max-sm:w-full"
            aria-label={t('person')}
            value={view.person.id}
            options={view.people.map((p) => ({ value: p.id, label: name(p) }))}
            onValueChange={(id) => router.push(`/kpis/career?person=${id}`)}
          />
        </div>
      ) : null}
      {view.blocks.length === 0 ? (
        <DataState kind="empty" message={t('nothingShown')} />
      ) : (
        <div
          className={cn(
            'grid items-start gap-4',
            side.length && main.length && 'xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]',
          )}
          data-career-view={view.person.id}
        >
          {main.length ? <div className="flex min-w-0 flex-col gap-4">{main.map(draw)}</div> : null}
          {side.length ? <div className="flex min-w-0 flex-col gap-4">{side.map(draw)}</div> : null}
        </div>
      )}
    </>
  );
}

function Card({
  block,
  title,
  aside,
  children,
}: {
  block: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col rounded-xl border border-border bg-raised shadow-1"
      data-career-block={block}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 className="flex items-center gap-3 break-words font-display text-lg font-semibold text-strong">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** The words over a table's columns, on a wide screen; each cell says its own to a reader who cannot see them. */
function Heads({ words, grid }: { words: string[]; grid: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('hidden gap-4 border-t border-border px-5 py-3 text-sm font-medium text-muted md:grid', grid)}
    >
      {words.map((w) => (
        <span key={w}>{w}</span>
      ))}
    </div>
  );
}

function Score({ pct, label, className }: { pct: number; label: string; className?: string }) {
  const { pct: words } = useFigures();
  const at = Math.max(0, Math.min(100, pct));
  return (
    <div className={cn('flex min-w-0 items-center gap-3 md:flex-col md:items-stretch md:gap-1.5', className)}>
      <span className="shrink-0 font-display text-lg font-semibold text-strong" data-career-pct>
        {words(pct)}
      </span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(at)}
        aria-valuetext={words(pct)}
        className="h-1.5 flex-1 overflow-hidden rounded-pill bg-pressed md:flex-none"
      >
        <div className="h-full rounded-pill bg-primary" style={{ inlineSize: `${at}%` }} />
      </div>
    </div>
  );
}

const CYCLE_GRID = 'md:grid-cols-[1fr_1.5fr_0.8fr_1.2fr]';

function Cycles({ title, cycles, person }: { title: string; cycles: CareerCycle[]; person: string }) {
  const t = useTranslations('pages.career');
  const tc = useTranslations();
  const { locale, n } = useFigures();
  const stepName = ({ step, step_name: own }: CareerCycle) =>
    own ? (locale === 'ar' ? own.title_ar : own.title_en) : tc(`pages.appraisal.step.${step}`);
  return (
    <Card block="cycles" title={title}>
      {cycles.length === 0 ? (
        <p className="border-t border-border p-5 text-sm text-muted">{t('onRecord', { count: 0 })}</p>
      ) : (
        <>
          <Heads grid={CYCLE_GRID} words={[t('cycle'), t('result'), t('grade'), t('achievements')]} />
          <ul>
            {cycles.map((c) => (
              <li
                key={c.id}
                className={cn(
                  'flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-5 py-4 md:grid md:gap-4',
                  CYCLE_GRID,
                )}
                data-career-cycle={c.name}
              >
                <span className="min-w-0 break-words font-medium text-strong">
                  <bdi>{c.name}</bdi>
                </span>
                {c.result ? (
                  <Score
                    pct={c.result.pct}
                    label={`${t('result')} ${c.name}`}
                    className="max-md:order-3 max-md:flex-1 max-md:basis-32"
                  />
                ) : (
                  <span className="text-sm text-muted max-md:order-3" data-career-no-result>
                    {t('noResult')}
                  </span>
                )}
                <span className="max-md:order-2" data-career-grade>
                  {c.result ? (
                    c.result.grade ? (
                      <StatusChip tone={c.result.passed ? 'success' : 'warning'}>
                        <span className="sr-only">{t('grade')} </span>
                        <bdi>{c.result.grade}</bdi>
                      </StatusChip>
                    ) : null
                  ) : (
                    <StatusChip tone="neutral">{stepName(c)}</StatusChip>
                  )}
                </span>
                {c.counted !== null ? (
                  <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted max-md:order-4 max-md:basis-full">
                    <StatusChip tone="neutral">
                      <span data-career-counted>{n(c.counted)}</span>
                    </StatusChip>
                    <span>
                      <span className="md:sr-only">{t('achievements')} </span>
                      {t('counted')}
                    </span>
                    <Link
                      href={`/appraisal?cycle=${c.evidence_from}&person=${person}`}
                      aria-label={t('viewThemOf', { cycle: c.name })}
                      className={cn(LINK, 'inline-flex min-h-11 items-center font-medium md:min-h-6')}
                      data-career-view-them
                    >
                      {t('viewThem')}
                    </Link>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

const KPI_GRID = 'md:grid-cols-[1.7fr_1fr_1fr_1.2fr]';

function CompanyKpis({ title, block, cycles }: { title: string; block: CareerBlock; cycles: CareerCycle[] }) {
  const t = useTranslations('pages.career');
  const { locale, withUnit } = useFigures();
  // the board's order: the oldest first, the newest open
  const offered = [...cycles].reverse();
  const [open, setOpen] = useState(offered.at(-1)?.id ?? '');
  const here = offered.find((c) => c.id === open) ?? offered.at(-1);
  const rows = (here?.company_kpis ?? []).slice(0, block.rows);
  const target = (k: CompanyKpi) =>
    k.scoring === 'pass_fail'
      ? t('met')
      : k.scoring === 'rating'
        ? withUnit(k.rating_max ?? 0, null)
        : k.target === null
          ? '—'
          : withUnit(k.target, k.unit);
  const actual = (k: CompanyKpi) =>
    k.actual === null
      ? '—'
      : k.scoring === 'pass_fail'
        ? t(k.pct ? 'met' : 'notMet')
        : withUnit(k.actual, k.scoring === 'rating' ? null : k.unit);
  return (
    <Card
      block="company_kpis"
      title={title}
      aside={
        offered.length > 1 ? (
          <Tabs
            label={t('cycleTabs')}
            value={here?.id ?? ''}
            onValueChange={setOpen}
            tabs={offered.map((c) => ({ value: c.id, label: c.name }))}
          />
        ) : null
      }
    >
      {rows.length === 0 ? (
        <p className="border-t border-border p-5 text-sm text-muted">
          {here ? t('noCompanyKpis') : t('onRecord', { count: 0 })}
        </p>
      ) : (
        <>
          <Heads grid={KPI_GRID} words={[t('kpi'), t('target'), t('actual'), t('score')]} />
          <ul>
            {rows.map((k) => {
              const label = locale === 'ar' ? k.title_ar : k.title_en;
              return (
                <li
                  key={k.id}
                  className={cn(
                    'flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-5 py-4 md:grid md:gap-4',
                    KPI_GRID,
                  )}
                  data-career-kpi={k.id}
                >
                  <span className="min-w-0 break-words text-strong max-md:basis-full max-md:font-medium">{label}</span>
                  <span className="text-sm md:text-base md:text-strong">
                    <span className="text-muted md:sr-only">{t('target')} </span>
                    <span data-career-target>{target(k)}</span>
                  </span>
                  <span className="text-sm md:text-base md:text-strong">
                    <span className="text-muted md:sr-only">{t('actual')} </span>
                    <span data-career-actual>{actual(k)}</span>
                  </span>
                  {k.pct === null ? (
                    <span className="text-muted">
                      <span className="sr-only">{t('score')} </span>—
                    </span>
                  ) : (
                    <Score pct={k.pct} label={label} className="max-md:basis-full" />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}

function Strengths({ title, rows, of }: { title: string; rows: Strength[]; of: string | null }) {
  const t = useTranslations('pages.career');
  const { locale, n, withUnit } = useFigures();
  // the records of Achievements open while the module is on (V848)
  const opens = (useMaybeMe()?.levels.kpis ?? 'view') !== 'none';
  const line = (s: Strength) => {
    const cycle = of ?? '';
    if (s.scoring === 'pass_fail') return t('line.met', { cycle });
    if (s.scoring === 'rating') return t('line.rated', { actual: n(s.actual ?? 0), max: n(s.rating_max ?? 0), cycle });
    const figures = { actual: n(s.actual ?? 0), target: withUnit(s.target ?? 0, s.unit), cycle };
    return s.direction === 'lower' ? t('line.against', figures) : t('line.of', figures);
  };
  return (
    <Card
      block="strengths"
      title={title}
      aside={
        rows.length ? (
          <StatusChip tone="neutral">
            <span data-career-strength-count>{n(rows.length)}</span>
          </StatusChip>
        ) : null
      }
    >
      {rows.length === 0 ? (
        <p className="border-t border-border p-5 text-sm text-muted">{of ? t('noStrengths') : t('noStrengthsYet')}</p>
      ) : (
        <ul>
          {rows.map((s) => (
            <li
              key={s.id}
              className="flex flex-col gap-1.5 border-t border-border px-5 py-4"
              data-career-strength={s.id}
            >
              <h3 className="flex items-center gap-2 font-display text-[15px] font-medium text-strong">
                <Star aria-hidden="true" className="size-[18px] shrink-0 text-accent-ink" />
                <span className="min-w-0 break-words">{locale === 'ar' ? s.title_ar : s.title_en}</span>
              </h3>
              <p className="flex items-start gap-2 text-sm" data-career-figure>
                <LineChart aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
                <span className="min-w-0">{line(s)}</span>
              </p>
              {s.achievement ? (
                <p className="flex items-start gap-2 text-sm">
                  <Link2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted max-md:mt-3.5" />
                  <span className="min-w-0 break-words">
                    {opens ? (
                      <Link
                        href={`/kpis/achievements/${s.achievement.id}`}
                        className={cn(LINK, 'font-medium max-md:inline-flex max-md:min-h-11 max-md:items-center')}
                        data-career-proof={s.achievement.number}
                      >
                        {s.achievement.number}
                      </Link>
                    ) : (
                      <span className="font-medium">{s.achievement.number}</span>
                    )}{' '}
                    <bdi>{s.achievement.title}</bdi>{' '}
                    <span className="whitespace-nowrap text-muted">
                      {formatDate(`${s.achievement.happened_on}T12:00:00+03:00`, locale)}
                    </span>
                  </span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
