'use client';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMaybeMe } from '@/core/auth/me-context';
import { useSheetWords } from '@/core/export/use-sheet-words';
import { formatDate, formatMoney } from '@/core/i18n/format';
import { CappedNote } from '@/modules/partners/screens/CappedNote';
import { Button, buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { ExportButton } from '@/ui/ExportButton';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { MonthPicker } from '@/ui/MonthPicker';
import { PageHeader } from '@/ui/PageHeader';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { cn } from '@/ui/cn';
import { achievementsSheet } from '../export';
import {
  ACHIEVEMENT_SORTS,
  hrefOf,
  sortAchievements,
  type AchievementPage,
  type AchievementRow,
  type AchievementSortKey,
  type Category,
  type ListFilter,
} from '../types';
import { displayLine } from '../types';

const ALL = '__all';

/**
 * Achievements under KPIs (GC-4): one lean list — category, mine or all, month, and the Backfilled, Past work and
 * Needs owner switches, all kept in the address. Each row is the achievement's own line, its category, owner, date and
 * marks; it opens the record page. Log achievement is the one primary action. The list reads the door's first 200;
 * past them, a line says how many it shows of how many (QA-514, as Partners does, QA-506).
 */
export function AchievementList({
  page,
  filter,
  categories,
  people,
  canLog,
  viewingAs = null,
}: {
  page: AchievementPage | null;
  filter: ListFilter;
  categories: Category[];
  people: Record<string, string>;
  canLog: boolean;
  /** Landing 59: the TEST person this device is switched into, by name — the list is what they may see. */
  viewingAs?: string | null;
}) {
  const t = useTranslations('pages.achievements');
  const levels = useMaybeMe()?.levels;
  const seesCareer = (levels?.career ?? 'none') !== 'none';
  const sheetWords = useSheetWords();
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  // a filter pressed on a saved view leaves the view: its pill stays pressed only while the list is what it kept
  const go = (next: ListFilter, view?: string) => router.push(hrefOf({ ...next, view }));
  const toggle = (k: 'backfilled' | 'past' | 'needsOwner') => go({ ...filter, [k]: filter[k] ? undefined : true });
  // the sort only orders the list — it filters nothing out, so it never brings up Clear filters, and Clear filters
  // keeps it
  const filtered = Object.entries(filter).some(([k, v]) => k !== 'sort' && k !== 'view' && !!v);
  const clear = () => go({ sort: filter.sort });
  const openView = (v: { key: string; query?: Record<string, unknown> }) =>
    v.query ? go(v.query as ListFilter, v.key) : clear();
  // Landing 59: the filters that narrow the list, in words, so a short or empty list says why
  const picked = categories.find((c) => c.code === filter.category);
  const active = [
    filter.category ? (picked ? (locale === 'ar' ? picked.name_ar : picked.name_en) : filter.category) : null,
    filter.mine ? t('filters.mine') : null,
    filter.month
      ? formatDate(`${filter.month}-01T12:00:00+03:00`, locale, { day: undefined, month: 'long', year: 'numeric' })
      : null,
    filter.backfilled ? t('filters.backfilled') : null,
    filter.past ? t('filters.past') : null,
    filter.needsOwner ? t('filters.needsOwner') : null,
  ].filter((x): x is string => !!x);
  const rows = sortAchievements(page?.rows ?? [], filter.sort, locale);
  const top = categories.filter((c) => !c.parent_id);
  const options = [
    { value: ALL, label: t('filters.allCategories') },
    ...categories.map((c) => ({
      value: c.code,
      label: (c.parent_id ? '— ' : '') + (locale === 'ar' ? c.name_ar : c.name_en),
    })),
  ];
  return (
    <>
      <PageHeader
        title={t('title')}
        // the count in words, as Partners says its own ("6 organisations") — a bare "0" read as nothing
        meta={
          page ? (
            <>
              <span className="font-data" data-achievements-total>
                {t('count', { count: page.total })}
              </span>
              {page.whose ? <span data-whose={page.whose}> · {tc(`whose.${page.whose}`)}</span> : null}
            </>
          ) : undefined
        }
        actions={
          <>
            {seesCareer ? (
              <Link
                href="/kpis/career"
                className={cn(buttonVariants({ variant: 'secondary' }), canLog ? 'max-sm:hidden' : 'max-sm:h-11')}
                data-achievements-career
              >
                {tc('nav.career')}
              </Link>
            ) : null}
            {canLog ? (
              <Link
                href="/kpis/achievements/past"
                className={cn(buttonVariants({ variant: 'secondary' }), 'max-sm:hidden')}
                data-achievements-past
              >
                {t('past.title')}
              </Link>
            ) : null}
            {canLog ? (
              <Link
                href="/kpis/achievements/new"
                className={buttonVariants({ variant: 'primary' })}
                data-log-achievement
              >
                <Plus aria-hidden="true" />
                {t('log')}
              </Link>
            ) : null}
            {/* V816: on a phone Log achievement is the one action; the others stand behind the ⋯ */}
            {canLog ? (
              <Menu>
                <MenuTrigger asChild>
                  <Button aria-label={tc('common.more')} className="sm:hidden" data-achievements-more>
                    ⋯
                  </Button>
                </MenuTrigger>
                <MenuContent>
                  <MenuItem asChild>
                    <Link href="/kpis/achievements/past" data-menu-achievements-past>
                      {t('past.title')}
                    </Link>
                  </MenuItem>
                  {seesCareer ? (
                    <MenuItem asChild>
                      <Link href="/kpis/career" data-menu-achievements-career>
                        {tc('nav.career')}
                      </Link>
                    </MenuItem>
                  ) : null}
                </MenuContent>
              </Menu>
            ) : null}
          </>
        }
      />
      <SavedViewsBar
        page="kpis"
        fixed={[{ key: 'all', label: tc('common.all') }]}
        current={filter.view ?? (filtered ? '' : 'all')}
        query={{ ...filter, view: undefined }}
        onOpen={openView}
        canShare={levels?.kpis === 'full'}
        onDefault={(v) => {
          // a view set as the default opens on the bare page only: an address that says more is kept
          if (hrefOf(filter) === hrefOf({})) openView(v);
        }}
      >
        <ExportButton
          name="achievements"
          filtered={filtered}
          read={(everything) => achievementsSheet(sheetWords, everything, filter)}
        />
      </SavedViewsBar>
      {/* One line of filters, every control at the same height and top: the month's "Any month" line sits under
          its own box, so the row aligns on the boxes' tops (aligned on the bottom, the month box rode higher than
          the rest). Its label stands beside its box. On a phone the two menus take the full width. */}
      <div className="flex flex-wrap items-start gap-2" data-achievement-filters>
        <Select
          aria-label={t('filters.category')}
          className="w-full sm:w-48"
          value={filter.category ?? ALL}
          options={options}
          onValueChange={(v) => go({ ...filter, category: v === ALL ? undefined : v })}
        />
        {/* FIX-01: the sort menu — the columns are not sortable, so the order is a menu, kept in the address. */}
        <Select
          aria-label={t('filters.sort')}
          className="w-full sm:w-44"
          value={filter.sort ?? ''}
          placeholder={t('filters.sort')}
          options={ACHIEVEMENT_SORTS.map((k) => ({ value: k, label: t(`filters.sort_${k}`) }))}
          onValueChange={(v) => go({ ...filter, sort: (v as AchievementSortKey) || undefined })}
        />
        <div
          role="group"
          aria-label={t('filters.mine')}
          className="inline-flex h-[var(--control-h)] rounded-md border border-border-strong"
        >
          {[false, true].map((m) => (
            <button
              key={String(m)}
              type="button"
              aria-pressed={!!filter.mine === m}
              onClick={() => go({ ...filter, mine: m || undefined })}
              className={cn(
                'h-full px-3 text-sm first:rounded-s-md last:rounded-e-md',
                !!filter.mine === m ? 'bg-accent-soft text-text' : 'text-muted hover:bg-surface',
              )}
            >
              {m ? t('filters.mine') : t('filters.all')}
            </button>
          ))}
        </div>
        <label className="flex items-start gap-2 text-sm text-muted" data-month-filter>
          <span className="flex h-[var(--control-h)] shrink-0 items-center">{t('filters.month')}</span>
          <MonthPicker
            id="month-filter"
            value={filter.month}
            onChange={(v) => go({ ...filter, month: v })}
            emptyLabel={t('filters.anyMonth')}
            className="w-64"
          />
        </label>
        {filtered && page?.rows.length !== 0 ? (
          <Button size="sm" variant="ghost" className="h-[var(--control-h)]" onClick={clear} data-clear-filters-row>
            {t('filters.clear')}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-1" data-achievement-switches>
        {(['backfilled', 'past', 'needsOwner'] as const).map((k) => (
          <div key={k} className="flex items-center gap-3" data-achievement-switch={k}>
            <Switch checked={!!filter[k]} onCheckedChange={() => toggle(k)} label={t(`filters.${k}`)} />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-text">{t(`filters.${k}`)}</span>
              <span className="block text-sm text-muted">{t(`filters.meaning.${k}`)}</span>
            </span>
          </div>
        ))}
      </div>
      {viewingAs ? (
        <p className="text-sm text-muted" data-achievements-viewing-as>
          {t('viewingAs', { name: viewingAs })}
        </p>
      ) : null}
      {active.length ? (
        <p className="text-sm text-muted" data-achievements-active-filters>
          {t('activeFilters', { list: active.join(' · ') })}
        </p>
      ) : null}
      {!page ? (
        <DataState
          kind="failed"
          what={t('title')}
          message={tc('state.failed', { what: t('title') })}
          onRetry={() => router.refresh()}
          retryLabel={tc('common.tryAgain')}
        />
      ) : page.rows.length === 0 ? (
        <DataState
          kind="empty"
          message={filtered ? t('noMatch') : t('empty')}
          action={
            filtered ? (
              <Button size="sm" variant="secondary" onClick={clear} data-clear-filters>
                {t('filters.clear')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul
          className="flex flex-col divide-y divide-border rounded-lg border border-border bg-raised"
          data-achievement-list
        >
          {rows.map((r) => (
            <Row key={r.id} row={r} owner={r.owner_id ? (people[r.owner_id] ?? '') : null} top={top} />
          ))}
        </ul>
      )}
      {page && page.rows.length === 0 && !filtered ? <HowTheyGetHere canLog={canLog} /> : null}
      {page ? <CappedNote shown={page.rows.length} total={page.total} /> : null}
    </>
  );
}

/**
 * Landing 59 (the review of 26 Nov: "I do not see any achievements"): an empty list says how an achievement gets
 * here — each is logged by a person; finishing a task does not log one by itself — and, for a reader who cannot log,
 * that logging needs more access.
 */
function HowTheyGetHere({ canLog }: { canLog: boolean }) {
  const t = useTranslations('pages.achievements.how');
  return (
    <div className="flex flex-col gap-1 text-sm text-muted" data-achievements-how>
      <p className="font-medium text-text">{t('title')}</p>
      <ul className="flex list-disc flex-col gap-1 ps-5">
        <li>{t('log')}</li>
        <li>{t('task')}</li>
        {canLog ? (
          <li>
            {t('past')}{' '}
            <Link href="/kpis/achievements/past" className="text-accent-ink underline" data-achievements-how-past>
              {t('pastLink')}
            </Link>
          </li>
        ) : null}
        <li>{t('notByItself')}</li>
      </ul>
      {canLog ? null : <p data-achievements-how-read-only>{t('readOnly')}</p>}
    </div>
  );
}

function Row({ row, owner, top }: { row: AchievementRow; owner: string | null; top: Category[] }) {
  const t = useTranslations('pages.achievements');
  const locale = useLocale() as 'en' | 'ar';
  const category = locale === 'ar' ? row.category_ar : row.category_en;
  const parent = row.parent_category ? top.find((c) => c.code === row.parent_category) : undefined;
  return (
    <li data-achievement-row={row.id}>
      <Link
        href={`/kpis/achievements/${row.id}`}
        className="flex min-w-0 flex-col items-stretch gap-1 px-4 py-3 hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 break-words font-medium text-text" data-achievement-title>
            <bdi>{displayLine(locale === 'ar' ? row.line_ar : row.line_en)}</bdi>
          </span>
          <span className="block truncate text-sm text-muted">
            {parent ? `${locale === 'ar' ? parent.name_ar : parent.name_en} · ` : ''}
            {category}
            {' · '}
            {owner ?? t('marks.unknown')}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {row.deal_value !== null ? (
            <span className="font-data tabular text-sm">{formatMoney(row.deal_value, locale)}</span>
          ) : null}
          <Marks row={row} />
          <span className="font-data text-sm text-muted tabular" data-achievement-number>
            {row.number}
          </span>
          <span className="text-sm text-muted tabular">
            {row.happened_on ? formatDate(row.happened_on, locale) : t('noDate')}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The marks an achievement carries (V68, V99, V400, V491): each a word, never a colour alone. */
export function Marks({ row }: { row: AchievementRow }) {
  const t = useTranslations('pages.achievements.marks');
  return (
    <>
      {row.draft ? <StatusChip tone="warning">{t('draft')}</StatusChip> : null}
      {row.backfilled ? <StatusChip tone="neutral">{t('backfilled')}</StatusChip> : null}
      {row.needs_owner ? <StatusChip tone="warning">{t('unknown')}</StatusChip> : null}
      {row.no_evidence ? <StatusChip tone="info">{t('noEvidence')}</StatusChip> : null}
      {row.counts_for_kpi === false ? <StatusChip tone="warning">{t('notForKpi')}</StatusChip> : null}
      {row.moved ? <StatusChip tone="info">{t('moved')}</StatusChip> : null}
      {row.logged_late ? <StatusChip tone="warning">{t('late')}</StatusChip> : null}
    </>
  );
}
