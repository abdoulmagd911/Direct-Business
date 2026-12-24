import {
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  FileText,
  FolderKanban,
  GitBranch,
  Handshake,
  Inbox,
  LineChart,
  SlidersHorizontal,
  Sun,
  Target,
  Trophy,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { START_RULES } from '@/core/settings/rules';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatDate, formatMoney, formatNumber } from '@/core/i18n/format';
import { dayHeading } from '@/modules/my-day/my-work';
import { DayBanner } from '@/modules/my-day/screens/DayBanner';
import { barFill, kpiFigure, kpiName, STATUS_TONE, type PaceStatus } from '@/modules/perf/pace';
import { periodName, reportName } from '@/modules/reports/export/outline';
import { StatusPill } from '@/modules/reports/screens/StatusPill';
import { useReportWords } from '@/modules/reports/screens/words';
import { buttonVariants } from '@/ui/button-variants';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { entityRoute } from '@/ui/entity-route';
import { NAV_ENTRIES } from '@/ui/shell/nav';
import { PageDoors } from '@/ui/shell/PageGroup';
import {
  appraisalLabel,
  appraisalYearOf,
  boardOf,
  hrefOf,
  quarterOf,
  type Asked,
  type Block,
  type BlockData,
  type FiguresAnswer,
  type FinanceAnswer,
  type FunnelAnswer,
  type KpiQuarterAnswer,
  type Layout,
  type LoadAnswer,
  type MyKpisAnswer,
  type MyPipelineAnswer,
  type ProjectsAnswer,
  type ReportHead,
  type ReportsBlockAnswer,
  type TodayAnswer,
  type AchievementsAnswer,
  type WaitKind,
  type WaitsAnswer,
} from '../types';
import type { Whose } from '@/modules/perf/types';
import { BlockMenu } from './BlockMenu';
import { Pills } from './Pills';
import { pick, useBlockName } from './words';

const noon = (day: string) => `${day}T12:00:00+03:00`;

const ICON: Record<BlockData['kind'], LucideIcon> = {
  today: Sun,
  waits: Inbox,
  kpi_pace: LineChart,
  my_kpis: Target,
  board: GitBranch,
  my_pipeline: GitBranch,
  projects: FolderKanban,
  team_load: Users,
  achievements: Trophy,
  finance: Wallet,
  figures: ChartNoAxesColumn,
  reports: FileText,
};

/** The page each block opens. The link shows once that page is built (the menu's own rule), never before. */
const OPENS: Partial<Record<BlockData['kind'], { page: string; href: string; word: string }>> = {
  today: { page: 'tasks', href: '/tasks', word: 'openTasks' },
  kpi_pace: { page: 'reports', href: '/reports/kpi-pace', word: 'openKpiPace' },
  my_kpis: { page: 'appraisal', href: '/appraisal', word: 'openAppraisal' },
  board: { page: 'pipeline', href: '/pipeline', word: 'openPipeline' },
  my_pipeline: { page: 'pipeline', href: '/pipeline', word: 'openPipeline' },
  projects: { page: 'projects', href: '/projects', word: 'openProjects' },
  team_load: { page: 'tasks', href: '/tasks', word: 'openTasks' },
  achievements: { page: 'kpis', href: '/kpis', word: 'openAchievements' },
  finance: { page: 'finance', href: '/finance', word: 'openFinance' },
  reports: { page: 'reports', href: '/reports', word: 'openReports' },
};
const built = (page: string) => NAV_ENTRIES.some((e) => e.page === page);

/**
 * The Overview (Landing 78, boards 40 to 43): the day, the two calendars it stands in, and the blocks this person's
 * arrangement shows. One column on a phone, two from 1024 px, a full block across both; the order on screen is the
 * order in the page.
 */
export function Overview({
  layout,
  blocks,
  asked,
  today,
  levels,
  start = START_RULES.appraisal_start,
}: {
  layout: Layout;
  blocks: { block: Block; read: BlockData | null }[];
  asked: Asked;
  today: string;
  levels: Record<string, string>;
  /** The first day of the appraisal year of today (V743), read on the server with the page. */
  start?: string | null;
}) {
  const t = useTranslations('pages.overview');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const nameOfBlock = useBlockName(asked.view);
  const now = quarterOf(today);
  return (
    <>
      <DayBanner
        eyebrow={tc('nav.overview')}
        heading={dayHeading(noon(today), locale)}
        line={t('periods', {
          year: String(now.year),
          quarter: now.quarter,
          // kept left to right inside an Arabic line, where it would otherwise read 27-2026
          appraisal: `\u2066${appraisalLabel(appraisalYearOf(today, start), start)}\u2069`,
        })}
      >
        {layout.can_team ? (
          <Pills
            label={t('view')}
            className="rounded-pill"
            items={(['team', 'me'] as const).map((v) => ({
              key: v,
              label: t(`views.${v}`),
              href: hrefOf({ ...asked, view: v }),
              on: asked.view === v,
            }))}
          />
        ) : null}
        <PageDoors of="overview" />
        <Link
          href={`/overview/arrange?view=${asked.view}`}
          className={cn(buttonVariants({ variant: 'secondary' }), 'max-sm:h-11')}
          data-overview-arrange
        >
          <SlidersHorizontal aria-hidden="true" />
          {t('arrange')}
        </Link>
      </DayBanner>
      {blocks.length === 0 ? (
        <DataState
          kind="empty"
          message={t('allHidden')}
          action={
            <Link
              href={`/overview/arrange?view=${asked.view}`}
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              {t('arrange')}
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2" data-overview-blocks={asked.view}>
          {blocks.map(({ block, read }) => {
            const board = boardOf(block.kind);
            const kind = (board ? 'board' : block.kind) as BlockData['kind'];
            const name = nameOfBlock(block);
            const Icon = ICON[kind];
            const opens = OPENS[kind];
            const { sub, count } = headOf(read, today, locale, t, (w) => tc(`whose.${w}`));
            return (
              <section
                key={block.kind}
                aria-label={name}
                data-overview-block={block.kind}
                className={cn(
                  'flex min-w-0 flex-col rounded-xl border border-border bg-raised shadow-1',
                  block.width === 'full' && 'lg:col-span-2',
                )}
              >
                <header className="flex items-center gap-3 border-b border-border px-4 py-4 sm:px-5">
                  <span
                    aria-hidden="true"
                    className="inline-grid size-10 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-ink [&_svg]:size-5"
                  >
                    <Icon />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-lg font-semibold leading-6 text-strong">
                      <bdi>{name}</bdi>
                    </h2>
                    {sub ? <p className="text-sm text-muted">{sub}</p> : null}
                  </div>
                  {count !== undefined ? (
                    <StatusChip tone="neutral">
                      <span className="font-data" data-overview-count>
                        {formatNumber(count, locale)}
                      </span>
                    </StatusChip>
                  ) : null}
                  <BlockMenu name={name} kind={block.kind} view={asked.view} blocks={layout.blocks} />
                </header>
                <div className="flex flex-1 flex-col">
                  {read ? (
                    <Body read={read} block={block} asked={asked} today={today} />
                  ) : (
                    <div className="p-4 sm:p-5">
                      <DataState
                        kind="failed"
                        message={tc('state.failed', { what: name })}
                        action={
                          <Link
                            href={hrefOf(asked)}
                            className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ms-auto max-sm:h-11')}
                          >
                            {tc('common.tryAgain')}
                          </Link>
                        }
                      />
                    </div>
                  )}
                </div>
                {opens && built(opens.page) && (levels[opens.page] ?? 'none') !== 'none' ? (
                  <footer className="border-t border-border px-4 sm:px-5">
                    <Link
                      href={board ? `${opens.href}?board=${encodeURIComponent(board)}` : opens.href}
                      className="inline-flex min-h-12 items-center gap-1.5 font-medium text-link underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {t(opens.word as 'openTasks')}
                      <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                    </Link>
                  </footer>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

type T = ReturnType<typeof useTranslations<'pages.overview'>>;

/** The line under a block's name and the number beside it. */
function headOf(
  read: BlockData | null,
  today: string,
  locale: 'en' | 'ar',
  t: T,
  whose: (w: Whose) => string,
): { sub?: string; count?: number } {
  if (!read) return {};
  const day = (d: string) => formatDate(noon(d), locale);
  switch (read.kind) {
    case 'today':
      return { sub: day(today) };
    case 'waits':
      return read.data.total > 0 ? { count: read.data.total } : {};
    case 'kpi_pace':
      return { sub: t('departmentYear', { from: day(`${read.data.year}-01-01`), to: day(`${read.data.year}-12-31`) }) };
    case 'my_kpis':
      return {
        sub: t('appraisalYear', { from: day(read.data.from), to: day(read.data.to) }),
      };
    case 'board':
      return { sub: t('openCards', { count: read.data.count }) };
    case 'my_pipeline':
      return { sub: t('myCards', { count: read.data.total, value: formatMoney(Number(read.data.value_sar), locale) }) };
    case 'projects':
      return read.data.total > 0 ? { count: read.data.total } : {};
    case 'team_load':
      return { sub: t('openTasksCount', { count: read.data.reduce((n, p) => n + p.open_tasks, 0) }) };
    case 'achievements':
      return {
        ...(read.data.whose ? { sub: whose(read.data.whose) } : {}),
        ...(read.data.total > 0 ? { count: read.data.total } : {}),
      };
    case 'finance':
      return { sub: t('fromTo', { from: day(read.data.from), to: day(read.data.to) }) };
    case 'figures':
      return { sub: t('fromTo', { from: day(read.data.period.from), to: day(read.data.period.to) }) };
    case 'reports':
      return {};
  }
}

function Body({ read, block, asked, today }: { read: BlockData; block: Block; asked: Asked; today: string }) {
  switch (read.kind) {
    case 'today':
      return <Today a={read.data} view={asked.view} />;
    case 'waits':
      return <Waits a={read.data} />;
    case 'kpi_pace':
      return <KpiQuarter a={read.data} asked={asked} rows={block.rows} />;
    case 'my_kpis':
      return <MyKpis a={read.data} asked={asked} rows={block.rows} />;
    case 'board':
      return <Funnel a={read.data} />;
    case 'my_pipeline':
      return <MyPipeline a={read.data} />;
    case 'projects':
      return <Projects a={read.data} today={today} />;
    case 'team_load':
      return <Load a={read.data} rows={block.rows} />;
    case 'achievements':
      return <Achievements a={read.data} />;
    case 'finance':
      return <Finance a={read.data} />;
    case 'figures':
      return <Figures a={read.data} />;
    case 'reports':
      return <Reports a={read.data} />;
  }
}

// ---------------------------------------------------------------- the pieces the blocks share

const Pad = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-4 p-4 sm:p-5">{children}</div>;

/** Nothing to show, in one quiet line. */
const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="p-4 text-muted sm:p-5" data-overview-empty>
    {children}
  </p>
);

function Tiles({ items }: { items: { key: string; label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map((i) => (
        <div key={i.key} className="flex min-w-0 flex-col-reverse justify-end gap-0.5 rounded-lg bg-surface p-3">
          <dt className="break-words text-xs font-medium text-muted">{i.label}</dt>
          <dd className="break-words font-data text-xl font-semibold text-strong tabular" data-overview-tile={i.key}>
            {i.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Bar({ label, fill, text, tone = 'bg-primary' }: { label: string; fill: number; text: string; tone?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fill}
      aria-valuetext={text}
      className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-pressed"
    >
      <div className={cn('h-full rounded-pill', tone)} style={{ inlineSize: `${fill}%` }} />
    </div>
  );
}

/** One row of a list block: its icon, two lines, what stands at its end, and the record it opens (when it has a page). */
function Row({
  icon: Icon,
  title,
  sub,
  end,
  href,
  ...rest
}: {
  icon?: LucideIcon;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  href?: string | null;
}) {
  const inner = (
    <>
      {Icon ? <Icon className="size-5 shrink-0 text-muted" aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="break-words font-medium text-strong">{title}</span>
        {sub ? <span className="break-words text-sm text-muted">{sub}</span> : null}
      </span>
      {end ? <span className="shrink-0 text-end text-sm text-muted">{end}</span> : null}
      {href ? <ChevronRight className="size-4 shrink-0 text-muted rtl:rotate-180" aria-hidden="true" /> : null}
    </>
  );
  const look = 'flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5';
  return (
    <li className="border-t border-border first:border-t-0" {...rest}>
      {href ? (
        <Link
          href={href}
          prefetch={false}
          className={cn(
            look,
            'hover:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
          )}
        >
          {inner}
        </Link>
      ) : (
        <div className={look}>{inner}</div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- the blocks

function Today({ a, view }: { a: TodayAnswer; view: Asked['view'] }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  const n = (v: number) => formatNumber(v, locale);
  return (
    <>
      <div className="p-4 pb-2 sm:p-5 sm:pb-2">
        <Tiles
          items={[
            { key: 'due_today', label: t('dueToday'), value: n(a.due_today) },
            { key: 'overdue', label: t('overdue'), value: n(a.overdue) },
            view === 'team'
              ? { key: 'done_today', label: t('doneToday'), value: n(a.done_today) }
              : { key: 'open', label: t('open'), value: n(a.open) },
          ]}
        />
      </div>
      {a.rows.length === 0 ? (
        <Quiet>{t('nothingDue')}</Quiet>
      ) : (
        <ul className="pb-2" data-overview-tasks>
          {a.rows.map((r) => {
            const sub =
              view === 'team' ? pick(locale, r.owner_en, r.owner_ar) : pick(locale, r.partner_en, r.partner_ar);
            return (
              <Row
                key={r.id}
                title={<bdi>{r.title}</bdi>}
                sub={sub ? <bdi>{sub}</bdi> : undefined}
                end={r.overdue ? t('overdue') : t('today')}
                href={entityRoute('task', r.id)}
              />
            );
          })}
        </ul>
      )}
    </>
  );
}

const WAIT_ICON: Record<WaitKind, LucideIcon> = {
  appraisal_self: ClipboardCheck,
  appraisal_acknowledge: ClipboardCheck,
  appraisal_start: ClipboardCheck,
  appraisal_review: ClipboardCheck,
  appraisal_lock: ClipboardCheck,
  task_raised: Inbox,
  question: CircleHelp,
  report_issue: FileText,
  project_start: FolderKanban,
};

/** `Monthly report · Nov 2026`. */
function useReportName(): (r: ReportHead) => string {
  const { t, locale } = useReportWords();
  return (r) =>
    `${reportName({ name_en: r.kind_en, name_ar: r.kind_ar }, locale, t)} · ${periodName(r, r.from, locale, t, true, r.year_start)}${
      // an issued one says its version in its number
      r.edition > 1 && !r.number ? ` · ${t('versionN', { n: r.edition })}` : ''
    }`;
}

/** The last report issued of each kind, then the drafts. */
function Reports({ a }: { a: ReportsBlockAnswer }) {
  const { t, locale } = useReportWords();
  const nameOfReport = useReportName();
  if (a.rows.length === 0) return <Quiet>{t('noneYet')}</Quiet>;
  return (
    <ul data-overview-reports>
      {a.rows.map((r) => (
        <Row
          key={r.id}
          icon={FileText}
          title={nameOfReport(r)}
          sub={
            <>
              <bdi>{r.number ?? t('noNumber')}</bdi> ·{' '}
              {r.issued_on
                ? formatDate(noon(r.issued_on), locale)
                : t('due', { day: formatDate(noon(r.due_on), locale) })}
            </>
          }
          end={<StatusPill status={r.status} />}
          href={`/reports/${r.id}`}
        />
      ))}
    </ul>
  );
}

function Waits({ a }: { a: WaitsAnswer }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  const nameOfReport = useReportName();
  if (a.rows.length === 0) return <Quiet>{t('nothingWaits')}</Quiet>;
  return (
    <ul data-overview-waits>
      {a.rows.map((r) => {
        const who = pick(locale, r.who_en, r.who_ar);
        const appraisal = r.kind.startsWith('appraisal_');
        const parts = r.report ? [nameOfReport(r.report)] : appraisal ? [who || r.title] : [r.title, who];
        const href = r.report
          ? `/reports/${r.id}`
          : r.kind === 'project_start'
            ? built('projects')
              ? '/projects'
              : null
            : appraisal
              ? `/appraisal/${r.id}`
              : entityRoute(r.entity, r.id);
        return (
          <Row
            key={`${r.kind}:${r.id}`}
            icon={WAIT_ICON[r.kind] ?? Inbox}
            title={t(`waits.${r.kind}`)}
            sub={<bdi>{parts.filter(Boolean).join(' · ')}</bdi>}
            end={r.on ? formatDate(noon(r.on), locale) : undefined}
            href={href}
          />
        );
      })}
    </ul>
  );
}

const TONE: Record<PaceStatus, string> = {
  on_track: 'bg-success',
  at_risk: 'bg-warning',
  behind: 'bg-danger',
  not_started: 'bg-border-strong',
  not_measured: 'bg-border-strong',
};

function KpiQuarter({ a, asked, rows }: { a: KpiQuarterAnswer; asked: Asked; rows: number }) {
  const t = useTranslations('pages.overview');
  const tk = useTranslations('pages.kpiPace');
  const locale = useLocale() as 'en' | 'ar';
  const cols = 'grid grid-cols-[minmax(0,1fr)_5rem_5rem_2.75rem] gap-x-2 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_3.5rem]';
  return (
    <Pad>
      <div className="flex flex-wrap gap-2">
        <Pills
          label={t('year')}
          items={a.years.map((y) => ({
            key: String(y),
            label: String(y),
            href: hrefOf({ ...asked, year: y }),
            on: y === a.year,
          }))}
        />
        <Pills
          label={t('quarter')}
          items={[1, 2, 3, 4].map((q) => ({
            key: `q${q}`,
            label: t('q', { quarter: q }),
            href: hrefOf({ ...asked, quarter: q }),
            on: q === a.quarter,
          }))}
        />
      </div>
      {a.rows.length === 0 ? (
        <p className="text-muted" data-overview-empty>
          {t('noKpis')}
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {(['on_track', 'at_risk', 'behind'] as const).map((s) => (
              <li key={s}>
                <StatusChip tone={STATUS_TONE[s]}>
                  {tk(`status.${s}`)}{' '}
                  <span className="font-data" data-overview-kpis={s}>
                    {formatNumber(a.counts[s], locale)}
                  </span>
                </StatusChip>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3">
            <div className={cn(cols, 'text-xs font-medium text-muted')} aria-hidden="true">
              <span>{t('kpi')}</span>
              <span className="text-end">{t('quarterTarget', { quarter: a.quarter })}</span>
              <span className="text-end">{tk('actual')}</span>
              <span className="text-end">{tk('pace')}</span>
            </div>
            <ul className="flex flex-col gap-3">
              {a.rows.slice(0, rows).map((r) => {
                const own = pick(locale, r.name_en, r.name_ar);
                const name = kpiName(own, r, tk);
                const figure = (v: number | null) => kpiFigure(v, r, locale);
                const missing = r.measure === 'typed' && (r.measured ?? 0) < (r.months ?? 0);
                const pace = r.pace === null ? '—' : `${formatNumber(r.pace, locale)}%`;
                return (
                  <li key={r.id} className="flex flex-col gap-1.5" data-overview-kpi={r.status}>
                    <div className={cn(cols, 'items-baseline text-sm')}>
                      <span className="min-w-0">
                        <bdi className="break-words font-medium text-strong">{name}</bdi>
                        {missing ? (
                          <span className="block text-xs text-muted" data-overview-typed-months>
                            {tk('typedMonths', { measured: r.measured ?? 0, months: r.months ?? 0 })}
                          </span>
                        ) : null}
                        {r.provisional ? (
                          <span className="block text-xs text-muted" data-overview-typed-provisional>
                            {t('provisional')}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-end font-data tabular">
                        <span className="sr-only">{t('quarterTarget', { quarter: a.quarter })} </span>
                        {figure(r.target)}
                      </span>
                      <span className="text-end font-data tabular">
                        <span className="sr-only">{tk('actual')} </span>
                        {figure(r.actual)}
                      </span>
                      <span className="text-end font-data font-semibold text-strong tabular">
                        <span className="sr-only">{tk('pace')} </span>
                        {pace}
                      </span>
                    </div>
                    <div className="flex">
                      <Bar
                        label={`${tk('pace')} — ${name}`}
                        fill={barFill(r.pace)}
                        text={r.pace === null ? tk(`status.${r.status}`) : `${tk(`status.${r.status}`)}, ${pace}`}
                        tone={TONE[r.status]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </Pad>
  );
}

function MyKpis({ a, asked, rows }: { a: MyKpisAnswer; asked: Asked; rows: number }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  return (
    <Pad>
      <div>
        <Pills
          label={t('appraisalYearLabel')}
          items={a.years.map((y) => ({
            key: `a${y}`,
            label: appraisalLabel(y, a.starts[y]),
            href: hrefOf({ ...asked, appraisal: y }),
            on: y === a.year,
          }))}
        />
      </div>
      {a.rows.length === 0 ? (
        <p className="text-muted" data-overview-empty>
          {t('noKpis')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {a.rows.slice(0, rows).map((r) => {
            const name = pick(locale, r.name_en, r.name_ar);
            const pct = r.pct === null ? '—' : `${formatNumber(r.pct, locale)}%`;
            const of = t('xOfY', { x: formatNumber(r.actual, locale), y: formatNumber(r.target, locale) });
            return (
              <li key={r.id} className="flex flex-col gap-1.5" data-overview-my-kpi>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <bdi className="min-w-0 break-words font-medium text-strong">{name}</bdi>
                  <span className="shrink-0 font-data tabular">
                    <span className="text-muted">{of}</span> <bdi className="font-semibold text-strong">{pct}</bdi>
                  </span>
                </div>
                <div className="flex">
                  <Bar label={name} fill={barFill(r.pct)} text={pct} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Pad>
  );
}

function Funnel({ a }: { a: FunnelAnswer }) {
  const t = useTranslations('pages.overview');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const most = Math.max(1, ...a.stages.map((s) => s.count));
  if (a.stages.length === 0) return <Quiet>{t('noStages')}</Quiet>;
  return (
    <Pad>
      <ol className="flex flex-col gap-1.5">
        {a.stages.map((s) => {
          const name = pick(locale, s.name_en, s.name_ar);
          const money = `${formatMoney(Number(s.value_sar), locale)} ${tc('sar')}`;
          return (
            <li key={s.stage} className="flex flex-col gap-1" data-overview-stage={s.stage}>
              {a.show_conversion && s.conversion !== null ? (
                <span
                  className="flex items-center gap-2 text-xs font-medium text-muted"
                  title={t('conversion', { stage: name })}
                >
                  <ChevronDown className="size-4" aria-hidden="true" />
                  <span className="sr-only">{t('conversion', { stage: name })} </span>
                  <span className="font-data" data-overview-conversion>
                    {formatNumber(s.conversion, locale)}%
                  </span>
                </span>
              ) : null}
              <span className="flex items-baseline justify-between gap-3">
                <bdi className="min-w-0 break-words text-sm font-medium text-strong">{name}</bdi>
                {a.show_count ? (
                  <span className="font-data text-lg font-semibold text-strong tabular">
                    {formatNumber(s.count, locale)}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-3">
                <Bar
                  label={name}
                  fill={Math.round((100 * s.count) / most)}
                  text={[a.show_count ? formatNumber(s.count, locale) : '', a.show_value ? money : '']
                    .filter(Boolean)
                    .join(' · ')}
                />
                {a.show_value ? <span className="shrink-0 font-data text-sm tabular">{money}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {a.show_value ? (
        <p className="flex gap-1.5 self-start rounded-pill border border-border px-2.5 py-1 text-xs font-medium text-strong">
          {t('openValue')}
          <span className="font-data" data-overview-open-value>
            {formatMoney(Number(a.value_sar), locale)} {tc('sar')}
          </span>
        </p>
      ) : null}
    </Pad>
  );
}

function MyPipeline({ a }: { a: MyPipelineAnswer }) {
  const t = useTranslations('pages.overview');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  if (a.rows.length === 0) return <Quiet>{t('noCards')}</Quiet>;
  return (
    <ul>
      {a.rows.map((r) => (
        <Row
          key={r.id}
          icon={r.entity === 'opportunity' ? Handshake : GitBranch}
          title={<bdi>{r.title}</bdi>}
          sub={
            <bdi>
              {[
                pick(locale, r.partner_en, r.partner_ar),
                r.value_sar === null ? '' : `${formatMoney(Number(r.value_sar), locale)} ${tc('sar')}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </bdi>
          }
          end={<StatusChip tone="neutral">{pick(locale, r.stage_en, r.stage_ar)}</StatusChip>}
          href={entityRoute(r.entity, r.id)}
        />
      ))}
    </ul>
  );
}

function Projects({ a, today }: { a: ProjectsAnswer; today: string }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  if (a.rows.length === 0) return <Quiet>{t('noProjects')}</Quiet>;
  return (
    <ul>
      {a.rows.map((r) => (
        <Row
          key={r.id}
          icon={FolderKanban}
          title={<bdi>{r.name}</bdi>}
          sub={[
            pick(locale, r.status_en, r.status_ar),
            r.due_on ? (r.due_on < today ? t('overdue') : formatDate(noon(r.due_on), locale)) : '',
          ]
            .filter(Boolean)
            .join(' · ')}
          end={
            r.pct === null ? undefined : (
              <span className="font-data tabular">
                {formatNumber(r.pct, locale)}% ·{' '}
                {t('xOfY', { x: formatNumber(r.done, locale), y: formatNumber(r.tasks, locale) })}
              </span>
            )
          }
          href={entityRoute('project', r.id)}
        />
      ))}
    </ul>
  );
}

function Load({ a, rows }: { a: LoadAnswer; rows: number }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  const people = [...a].sort((x, y) => y.open_tasks - x.open_tasks).filter((p) => p.open_tasks > 0);
  const most = Math.max(1, people[0]?.open_tasks ?? 0);
  if (people.length === 0) return <Quiet>{t('noOpenTasks')}</Quiet>;
  return (
    <Pad>
      <ul className="flex flex-col gap-4">
        {people.slice(0, rows).map((p) => {
          const name = pick(locale, p.full_name_en, p.full_name_ar);
          const n = formatNumber(p.open_tasks, locale);
          return (
            <li key={p.person_id} className="flex flex-col gap-1.5" data-overview-load>
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <bdi className="min-w-0 break-words font-medium text-strong">{name}</bdi>
                <span className="font-data font-semibold text-strong tabular">{n}</span>
              </span>
              <span className="flex">
                <Bar label={name} fill={Math.round((100 * p.open_tasks) / most)} text={n} />
              </span>
            </li>
          );
        })}
      </ul>
    </Pad>
  );
}

function Achievements({ a }: { a: AchievementsAnswer }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  if (a.rows.length === 0) return <Quiet>{t('noAchievements')}</Quiet>;
  return (
    <ul>
      {a.rows.map((r) => (
        <Row
          key={r.id}
          icon={Trophy}
          title={<bdi>{r.title}</bdi>}
          sub={pick(locale, r.category_en, r.category_ar)}
          end={r.happened_on ? formatDate(noon(r.happened_on), locale) : undefined}
          href={entityRoute('achievement', r.id)}
        />
      ))}
    </ul>
  );
}

function Finance({ a }: { a: FinanceAnswer }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  return (
    <Pad>
      {Number(a.provisional.units) > 0 ? (
        <p className="pb-2" data-overview-provisional>
          <StatusChip tone="warning">{t('provisional')}</StatusChip>
        </p>
      ) : null}
      <Tiles
        items={(['revenue', 'cost', 'profit'] as const).map((k) => ({
          key: k,
          label: t(`money.${k}`),
          value: formatMoney(Number(a[k]), locale),
        }))}
      />
    </Pad>
  );
}

function Figures({ a }: { a: FiguresAnswer }) {
  const t = useTranslations('pages.overview');
  const locale = useLocale() as 'en' | 'ar';
  const list = [
    ['sign_ups', a.tiles.clients.sign_ups],
    ['onboarded', a.tiles.clients.onboarded],
    ['tenders_submitted', a.tiles.tenders_submitted],
    ['awarded_value', a.tiles.awarded_value],
    ['partnerships_signed', a.tiles.partnerships_signed],
    ['government_contracts', a.tiles.government_contracts],
  ] as const;
  const show = (key: string, v: number | null, measured: boolean) =>
    v === null || !measured
      ? '—'
      : key === 'awarded_value'
        ? formatMoney(Number(v), locale)
        : formatNumber(Number(v), locale);
  return (
    <dl className="grid grid-cols-1 gap-x-8 p-4 sm:grid-cols-2 sm:p-5">
      {list.map(([key, tile]) => (
        <div key={key} className="flex items-baseline justify-between gap-3 border-b border-border py-2.5">
          <dt className="min-w-0 break-words text-sm font-medium text-strong">{t(`figures.${key}`)}</dt>
          <dd className="shrink-0 text-end font-data tabular" data-overview-figure={key}>
            <span className="text-lg font-semibold text-strong">{show(key, tile.value, tile.measured)}</span>{' '}
            <span className="text-sm text-muted">
              {t('lastYear', { value: show(key, tile.last_year, tile.last_year_measured) })}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
