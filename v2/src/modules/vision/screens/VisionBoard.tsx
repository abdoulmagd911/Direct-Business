'use client';
import {
  Award,
  BriefcaseBusiness,
  Building2,
  CheckSquare,
  ChevronRight,
  LayoutGrid,
  LineChart,
  Lock,
  User,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { useMaybeMe } from '@/core/auth/me-context';
import { ReportsTabs } from '@/modules/reports/screens/ReportsTabs';
import { AppraisalBanner } from '@/modules/appraisal/screens/AppraisalBanner';
import { barFill, kpiName, STATUS_TONE, type PaceStatus } from '@/modules/perf/pace';
import { buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Tabs } from '@/ui/Tabs';
import {
  columnLink,
  type BlockType,
  type BoardBlock,
  type BoardColumn,
  type ColumnType,
  type VisionBoard as Board,
} from '../types';

const COLUMN_ICON: Record<ColumnType, LucideIcon> = {
  column_appraisal: User,
  column_work: BriefcaseBusiness,
  column_department: Building2,
  column_plain: LayoutGrid,
};
const BLOCK_ICON: Record<BlockType, LucideIcon> = {
  personal_kpis: LineChart,
  evidence: Award,
  my_tasks: CheckSquare,
  latest_achievements: Award,
  kpi_pace: LineChart,
  department_year: Award,
};
const COUNTED = ['on_track', 'at_risk', 'behind'] as const;
const PLAN_TONE = { active: 'success', draft: 'info', closed: 'neutral' } as const;
const BAR: Record<PaceStatus, string> = {
  on_track: 'bg-success',
  at_risk: 'bg-warning',
  behind: 'bg-danger',
  not_started: 'bg-border-strong',
  not_measured: 'bg-border-strong',
};

/**
 * The Vision board (Landing 74, V672; boards 22 to 24): the month, and the columns an admin set, each a card with its
 * blocks and one link to the page behind it. Side by side on a wide screen; on a phone one at a time, chosen on the
 * row of names. It draws what it was given and changes nothing.
 */
export function VisionBoard({ board }: { board: Board }) {
  const t = useTranslations('pages.vision');
  const locale = useLocale() as 'en' | 'ar';
  const [open, setOpen] = useState('0');
  const seesReports = (useMaybeMe()?.levels.reports ?? 'none') !== 'none';
  const name = (x: { title_en: string; title_ar: string }) => (locale === 'ar' ? x.title_ar : x.title_en);
  return (
    <>
      <AppraisalBanner
        eyebrow={t('title')}
        title={formatDate(`${board.month}T12:00:00+03:00`, locale, { day: undefined, month: 'long', year: 'numeric' })}
      >
        {board.can_edit ? (
          <Link
            href="/settings/performance#setting-vision.board"
            className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'max-sm:h-11')}
            data-vision-edit
          >
            {t('change')}
          </Link>
        ) : null}
        <span className="inline-flex h-6 items-center gap-1.5 rounded-pill bg-raised px-2.5 text-xs font-semibold text-strong">
          <Lock aria-hidden="true" className="size-3.5" />
          {t('readOnly')}
        </span>
      </AppraisalBanner>
      {/* the way back to the other views; a phone has one tab row, the board's own columns (V11) */}
      {seesReports ? (
        <div className="hidden md:block">
          <ReportsTabs value="vision" />
        </div>
      ) : null}
      {board.columns.length === 0 ? (
        <DataState kind="empty" message={t('nothingShown')} />
      ) : (
        <>
          {board.columns.length > 1 ? (
            <Tabs
              className="md:hidden"
              label={t('columns')}
              value={open}
              onValueChange={setOpen}
              fill={board.columns.length <= 3}
              tabs={board.columns.map((c, i) => ({ value: String(i), label: name(c) }))}
            />
          ) : null}
          <div className="grid items-stretch gap-4 md:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]" data-vision-board>
            {board.columns.map((c, i) => (
              <Column key={i} board={board} column={c} title={name(c)} name={name} closed={open !== String(i)} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Column({
  board,
  column,
  title,
  name,
  closed,
}: {
  board: Board;
  column: BoardColumn;
  title: string;
  name: (x: { title_en: string; title_ar: string }) => string;
  /** Another column is the one open on a phone. */
  closed: boolean;
}) {
  const t = useTranslations('pages.vision');
  const tc = useTranslations();
  const Icon = COLUMN_ICON[column.type];
  const href = columnLink(board, column.type);
  const { appraisal, plan } = board;
  let sub: string | null = null;
  let chip: ReactNode = null;
  if (column.type === 'column_appraisal' && appraisal?.allowed) {
    sub = t('appraisalOf', { cycle: appraisal.cycle });
    if (appraisal.step)
      chip = (
        <StatusChip tone="neutral">
          {appraisal.step_name ? name(appraisal.step_name) : tc(`pages.appraisal.step.${appraisal.step}`)}
        </StatusChip>
      );
  } else if (column.type === 'column_department' && plan?.allowed) {
    sub = plan.status ? t('planOf', { year: String(plan.year) }) : t('noPlan', { year: String(plan.year) });
    if (plan.status)
      chip = <StatusChip tone={PLAN_TONE[plan.status]}>{tc(`settings.targets.status.${plan.status}`)}</StatusChip>;
  }
  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-border bg-raised shadow-1',
        closed && 'max-md:hidden',
      )}
      data-vision-column={column.type}
    >
      <header className="flex min-h-[5.75rem] items-center gap-3 p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent-ink">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="break-words font-display text-lg font-semibold text-strong">{title}</h2>
          {sub ? <p className="text-sm text-muted">{sub}</p> : null}
        </div>
        {chip}
      </header>
      {column.blocks.map((b, i) => (
        <Block key={i} board={board} block={b} title={name(b)} />
      ))}
      {href ? (
        <footer className="mt-auto border-t border-border px-5 py-2">
          <Link
            href={href}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-link underline underline-offset-[3px]"
            data-vision-open={column.type}
          >
            {t(`open.${column.type as Exclude<ColumnType, 'column_plain'>}`)}
            <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Link>
        </footer>
      ) : null}
    </section>
  );
}

function Block({ board, block, title }: { board: Board; block: BoardBlock; title: string }) {
  const t = useTranslations('pages.vision');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const Icon = BLOCK_ICON[block.type];
  const n = (x: number) => formatNumber(x, locale);
  const pct = (x: number | null) => (x === null ? '—' : `${n(Math.round(x))}%`);
  const quiet = (words: string) => <p className="text-sm text-muted">{words}</p>;
  const refused = (page: string) => quiet(tc('state.noAccess', { what: tc(page) }));

  // whose figures a block holds, said beside its name whatever an admin has named it (V734)
  const department = (
    <StatusChip tone="neutral">
      <span data-whose="department">{tc('whose.department')}</span>
    </StatusChip>
  );
  let aside: ReactNode = null;
  let body: ReactNode = null;
  switch (block.type) {
    case 'personal_kpis': {
      const a = board.appraisal;
      if (!a) break;
      if (!a.allowed) body = refused('nav.appraisal');
      else if (!a.id) body = quiet(t('noAppraisal'));
      else if (!a.kpis.length) body = quiet(t('noPersonalKpis'));
      else
        body = (
          <ul className="flex flex-col gap-3">
            {a.kpis.slice(0, block.rows).map((k) => {
              const label = locale === 'ar' ? k.title_ar : k.title_en;
              return (
                <Bar
                  key={k.id}
                  id={k.id}
                  label={label}
                  detail={t('of', { actual: k.actual === null ? '—' : n(k.actual), target: n(k.target) })}
                  pct={k.pct}
                  value={pct(k.pct)}
                  fill="bg-primary"
                />
              );
            })}
          </ul>
        );
      break;
    }
    case 'evidence': {
      const a = board.appraisal;
      if (!a) break;
      if (!a.allowed) body = refused('nav.appraisal');
      else
        aside = (
          <span className="text-sm text-muted">{t('evidence', { counted: n(a.counted), not: n(a.not_counted) })}</span>
        );
      break;
    }
    case 'my_tasks': {
      const k = board.tasks;
      if (!k) break;
      body = k.allowed ? (
        <Tiles
          tiles={[
            ['open', n(k.open), t('tile.open')],
            ['due_today', n(k.due_today), t('tile.dueToday')],
            ['done_month', n(k.done_month), t('tile.doneMonth')],
          ]}
        />
      ) : (
        refused('nav.tasks')
      );
      break;
    }
    case 'latest_achievements': {
      const a = board.achievements;
      if (!a) break;
      if (!a.allowed) {
        body = refused('nav.kpis');
        break;
      }
      aside = (
        <StatusChip tone="neutral">
          <span data-whose="mine">
            {tc('whose.mine')} · <span data-vision-mine>{t('thisYearCount', { count: a.total })}</span>
          </span>
        </StatusChip>
      );
      body = a.rows.length ? (
        <ul className="flex flex-col">
          {a.rows.slice(0, block.rows).map((r) => (
            <li key={r.id} className="flex items-baseline justify-between gap-3" data-vision-achievement={r.number}>
              <Link
                href={`/kpis/achievements/${r.id}`}
                className="min-w-0 break-words py-1.5 text-sm font-medium text-strong hover:underline max-md:py-3"
              >
                <bdi>{r.title}</bdi>
              </Link>
              <span className="shrink-0 text-sm text-muted">
                {formatDate(`${r.happened_on}T12:00:00+03:00`, locale)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        quiet(t('noAchievements'))
      );
      break;
    }
    case 'kpi_pace': {
      const p = board.pace;
      if (!p) break;
      if (p.allowed) aside = department;
      if (!p.allowed) body = refused('nav.kpis');
      else if (!p.total) body = quiet(tc('pages.kpiPace.empty'));
      else
        body = (
          <>
            <ul className="flex flex-wrap gap-2">
              {COUNTED.map((s) => (
                <li key={s}>
                  <StatusChip tone={STATUS_TONE[s]}>
                    {tc(`pages.kpiPace.status.${s}`)} <span data-vision-pace-count={s}>{n(p[s])}</span>
                  </StatusChip>
                </li>
              ))}
            </ul>
            <ul className="flex flex-col gap-3">
              {p.rows.slice(0, block.rows).map((r) => {
                const label = locale === 'ar' ? r.name_ar : r.name_en;
                return (
                  <Bar
                    key={r.id}
                    id={r.id}
                    label={kpiName(label, r, (k, v) => tc(`pages.kpiPace.${k}`, v))}
                    detail={r.pace === null ? tc(`pages.kpiPace.status.${r.status}`) : null}
                    pct={r.pace}
                    value={pct(r.pace)}
                    fill={BAR[r.status]}
                  />
                );
              })}
            </ul>
          </>
        );
      break;
    }
    case 'department_year': {
      const y = board.year;
      if (!y) break;
      if (y.allowed) aside = department;
      const tiles: [string, string, string][] = [];
      if (y.achievements !== null) tiles.push(['achievements', n(y.achievements), t('tile.achievements')]);
      if (y.tasks) {
        tiles.push(['open_tasks', n(y.tasks.open), t('tile.openTasks')]);
        tiles.push(['done_month', n(y.tasks.done_month), t('tile.doneMonth')]);
      }
      body = y.allowed ? <Tiles tiles={tiles} /> : refused('nav.kpis');
      break;
    }
  }
  return (
    <div className="flex flex-col gap-3 border-t border-border p-5" data-vision-block={block.type}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon aria-hidden="true" className="size-[18px] shrink-0 text-accent-ink" />
        <h3 className="min-w-0 flex-1 break-words font-display text-[15px] font-medium text-strong">{title}</h3>
        {aside}
      </div>
      {body}
    </div>
  );
}

function Bar({
  id,
  label,
  detail,
  pct,
  value,
  fill,
}: {
  id: string;
  label: string;
  detail: string | null;
  pct: number | null;
  value: string;
  fill: string;
}) {
  const at = barFill(pct);
  return (
    <li className="flex flex-col gap-1.5" data-vision-kpi={id}>
      <div className="flex items-baseline gap-2 text-sm">
        <span className="min-w-0 flex-1 break-words font-medium text-strong">
          <bdi>{label}</bdi>
        </span>
        {detail ? <span className="shrink-0 text-muted">{detail}</span> : null}
        <span className="shrink-0 font-semibold text-strong" data-vision-pct>
          {value}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(at)}
        aria-valuetext={value}
        className="h-1.5 overflow-hidden rounded-pill bg-pressed"
      >
        <div className={cn('h-full rounded-pill', fill)} style={{ inlineSize: `${at}%` }} />
      </div>
    </li>
  );
}

function Tiles({ tiles }: { tiles: [key: string, value: string, label: string][] }) {
  return (
    <dl className="flex flex-wrap gap-2">
      {tiles.map(([key, value, label]) => (
        <div
          key={key}
          className="flex min-w-min flex-1 basis-0 flex-col-reverse justify-end rounded-lg bg-surface p-3"
          data-vision-tile={key}
        >
          <dt className="break-words text-xs text-muted">{label}</dt>
          <dd className="font-display text-xl font-semibold text-strong">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
