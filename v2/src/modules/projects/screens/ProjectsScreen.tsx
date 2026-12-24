'use client';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useMe } from '@/core/auth/me-context';
import { useSheetWords } from '@/core/export/use-sheet-words';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { avatarOf } from '@/modules/org/types';
import { FilterMenu } from '@/modules/pipeline/screens/FilterMenu';
import { PipelineBanner } from '@/modules/pipeline/screens/PipelineBanner';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { ExportButton } from '@/ui/ExportButton';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { PageTrail } from '@/ui/shell/PageGroup';
import { projectsSheet } from '../export';
import type { ProjectsData } from '../load';
import {
  isLate,
  isOpen,
  listHref,
  named,
  nextSort,
  progressOf,
  projectsIn,
  readFilters,
  viewCounts,
  VIEWS,
  type Filters,
} from '../project';
import type { Column, Project } from '../types';
import { EditProjects } from './EditProjects';
import { ProjectSheet } from './ProjectSheet';
import { partnerOf, ProgressBar, StatusPill, useColumnWords } from './words';

/** Projects (boards 34, 36, 38 and 39): the projects this person is on or may see, as rows on a desk and cards on a phone. */
export function ProjectsScreen({
  data,
  filters,
  today,
  adding,
}: {
  data: ProjectsData;
  filters: Filters;
  today: string;
  adding: boolean;
}) {
  const t = useTranslations('pages.projects');
  const tn = useTranslations('nav');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const me = useMe();
  const sheetWords = useSheetWords();
  const { layout, can, projects } = data.answer;
  const people = data.org?.people ?? [];
  const words = useColumnWords(people);
  const [f, setF] = useState(filters);
  const [saved, setSaved] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'new' | 'edit' | null>(adding && can.add ? 'new' : null);

  const rows = projectsIn(projects, f, layout, words, locale);
  const counts = viewCounts(projects, f);
  const columns = layout.columns.filter((c) => c.shown);
  const filter = (next: Filters, view: string | null = null) => {
    setF(next);
    setSaved(view);
    window.history.replaceState(null, '', listHref(next));
  };
  const openView = (v: { key: string; query?: Record<string, unknown> }) =>
    v.query ? filter(readFilters(v.query), v.key) : filter({ ...f, view: readFilters({ view: v.key }).view });

  const heading = (key: string) => {
    const c = layout.columns.find((x) => x.key === key);
    return c ? named(c, locale) : '';
  };
  const choices = (pairs: [string, string][]) =>
    [...new Map(pairs.filter(([, label]) => label))]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  const col = (key: string) => layout.columns.find((c) => c.key === key)!;
  const chips = [
    {
      key: 'status' as const,
      options: layout.statuses
        .filter((s) => s.shown || projects.some((p) => p.status === s.key))
        .map((s) => ({ value: s.key, label: named(s, locale) })),
    },
    { key: 'owner' as const, options: choices(projects.map((p) => [p.owner_id, words(p, col('owner'))])) },
    {
      key: 'partner' as const,
      options: choices(projects.flatMap((p) => (p.partner_id ? [[p.partner_id, partnerOf(p, locale)]] : []))),
    },
    {
      key: 'type' as const,
      options: (['client', 'internal'] as const).map((v) => ({ value: v, label: t(`types.${v}`) })),
    },
  ];
  const filtered = chips.some((c) => f[c.key]);

  return (
    <div className="flex min-w-0 flex-col gap-5 max-sm:gap-4" data-projects>
      <PageTrail page="projects" label={tn('projects')} />
      <PipelineBanner
        eyebrow={tn('projects')}
        title={tn('projects')}
        sub={t('total', { count: projects.length, open: projects.filter(isOpen).length })}
      >
        {null}
      </PipelineBanner>

      <div className="flex flex-wrap items-center gap-3">
        <SavedViewsBar
          page="projects"
          fixed={VIEWS.map((v) => ({ key: v, label: `${t(`views.${v}`)} ${formatNumber(counts[v], locale)}` }))}
          current={saved ?? f.view}
          query={{ ...f }}
          onOpen={openView}
          canShare={me.levels.projects === 'full'}
          onDefault={(v) => {
            // a view set as the default opens on the bare page only: an address that says more is kept
            if (window.location.search === '') openView(v);
          }}
          className="min-w-0 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0"
        >
          <ExportButton
            name="projects"
            filtered={rows.length < projects.length}
            read={(everything) => projectsSheet(sheetWords, everything ? projects : rows, layout)}
          />
        </SavedViewsBar>
        <div className="ms-auto flex items-center gap-2 max-sm:w-full">
          {can.edit_layout ? (
            <Button
              className="max-sm:hidden"
              icon={<SlidersHorizontal aria-hidden="true" />}
              onClick={() => setSheet('edit')}
              data-edit-projects
            >
              {t('editColumns')}
            </Button>
          ) : null}
          {can.add ? (
            <Button
              variant="primary"
              className="max-sm:h-11 max-sm:flex-1"
              icon={<Plus aria-hidden="true" />}
              onClick={() => setSheet('new')}
              data-new-project
            >
              {t('newProject')}
            </Button>
          ) : null}
        </div>
      </div>

      <div
        className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4"
        data-filters
      >
        {chips.map((c) => (
          <FilterMenu
            key={c.key}
            name={c.key}
            label={heading(c.key)}
            all={t('any')}
            value={f[c.key]}
            options={c.options}
            onPick={(v) => filter({ ...f, [c.key]: v } as Filters)}
          />
        ))}
        {filtered ? (
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0 max-sm:h-11"
            icon={<X aria-hidden="true" />}
            onClick={() => filter({ view: f.view, sort: f.sort })}
            data-clear-filters
          >
            {t('clear')}
          </Button>
        ) : null}
      </div>

      {data.failed.length ? <DataState kind="failed" what={t('names')} onRetry={() => router.refresh()} /> : null}
      {rows.length === 0 ? (
        <DataState kind="empty" message={projects.length ? t('noMatch') : t('empty')} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border bg-raised shadow-1 max-md:hidden">
            <table className="w-full text-start" data-project-table>
              <thead>
                <tr className="border-b border-border">
                  {columns.map((c) => (
                    <th
                      key={c.id}
                      scope="col"
                      aria-sort={f.sort === c.key ? 'ascending' : f.sort === `-${c.key}` ? 'descending' : undefined}
                      className="px-2 py-1 text-start first:ps-3"
                    >
                      <button
                        type="button"
                        onClick={() => filter({ ...f, sort: nextSort(f.sort, c.key) }, saved)}
                        className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-pill px-2 text-sm font-medium text-muted hover:text-strong focus-visible:outline-2 focus-visible:outline-focus"
                        data-sort={c.key}
                      >
                        {named(c, locale)}
                        {f.sort === c.key ? (
                          <ChevronUp className="size-4 text-strong" aria-hidden="true" />
                        ) : (
                          <ChevronDown
                            className={cn('size-4', f.sort === `-${c.key}` && 'text-strong')}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </th>
                  ))}
                  <th className="w-11">
                    <span className="sr-only">{t('open')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((p) => (
                  <tr
                    key={p.id}
                    className="cursor-pointer hover:bg-surface"
                    // the whole row opens the project; its name is the link a keyboard and a screen reader use
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('a')) router.push(`/projects/${p.number}`);
                    }}
                    data-project-row={p.number}
                  >
                    {columns.map((c) => (
                      <td key={c.id} className="h-16 px-4 py-2 align-middle text-base first:ps-5">
                        <Cell
                          p={p}
                          c={c}
                          words={words}
                          today={today}
                          person={people.find((x) => x.id === p.owner_id)}
                        />
                      </td>
                    ))}
                    <td className="pe-3">
                      <ChevronRight className="size-5 text-muted rtl:rotate-180" aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-raised shadow-1 md:hidden">
            {rows.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.number}`}
                  className="flex w-full flex-col items-stretch gap-3 p-4 text-start active:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                  data-project-card={p.number}
                >
                  <span className="flex items-start gap-3">
                    <span className="min-w-0 flex-1 text-base font-medium text-strong [overflow-wrap:anywhere]">
                      {p.name}
                    </span>
                    <StatusPill project={p} />
                  </span>
                  <span className="text-sm text-muted">
                    <bdi className="font-data text-text">{p.number}</bdi>
                    {[partnerOf(p, locale), words(p, col('owner'))].filter(Boolean).map((x) => (
                      <span key={x}> · {x}</span>
                    ))}
                  </span>
                  <Progress p={p} wide />
                  <Dates p={p} today={today} icon />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {can.edit_layout ? (
        <Button
          className="w-full sm:hidden"
          size="lg"
          icon={<SlidersHorizontal aria-hidden="true" />}
          onClick={() => setSheet('edit')}
          data-edit-projects-phone
        >
          {t('editColumns')}
        </Button>
      ) : null}

      {sheet === 'new' ? (
        <ProjectSheet
          project={null}
          layout={layout}
          can={can}
          people={people}
          onClose={() => setSheet(null)}
          onSaved={(number) => router.push(`/projects/${number}`)}
        />
      ) : null}
      {sheet === 'edit' ? <EditProjects layout={layout} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

function Cell({
  p,
  c,
  words,
  today,
  person,
}: {
  p: Project;
  c: Column;
  words: (p: Project, c: Column) => string;
  today: string;
  person: Parameters<typeof avatarOf>[0] | undefined;
}): ReactNode {
  const locale = useLocale() as 'en' | 'ar';
  const text = words(p, c);
  if (c.built_in)
    switch (c.key) {
      case 'number':
        return <bdi className="whitespace-nowrap font-data text-sm text-strong">{text}</bdi>;
      case 'name':
        return (
          <Link
            href={`/projects/${p.number}`}
            className="font-medium text-strong hover:underline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {text}
          </Link>
        );
      case 'owner':
        return (
          <span className="inline-flex items-center gap-2 text-sm">
            {person ? <Avatar person={avatarOf(person, locale)} size="md" ring="none" decorative /> : null}
            {text}
          </span>
        );
      case 'status':
        return <StatusPill project={p} />;
      case 'dates':
        return <Dates p={p} today={today} />;
      case 'progress':
        return <Progress p={p} />;
      default:
        return <span className="text-sm">{text}</span>;
    }
  if (c.kind === 'link' && text)
    return (
      <a href={text} target="_blank" rel="noreferrer" dir="ltr" className="text-sm text-link hover:underline">
        {text.replace(/^https?:\/\//, '').slice(0, 30)}
      </a>
    );
  return <span className="text-sm">{text}</span>;
}

function Progress({ p, wide = false }: { p: Project; wide?: boolean }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  const value = progressOf(p);
  if (!p.tasks_total) return <span className="text-sm text-muted">{t('task.none')}</span>;
  const percent = (
    <span className={cn('font-display font-semibold text-strong', wide ? 'text-lg' : 'text-base')}>
      {formatNumber(value, locale)}%
    </span>
  );
  const of = (
    <span className="whitespace-nowrap text-sm text-muted">
      {t('doneOf', { done: formatNumber(p.tasks_done, locale), total: formatNumber(p.tasks_total, locale) })}
    </span>
  );
  return wide ? (
    <span className="flex items-center gap-3">
      {percent}
      <ProgressBar value={value} className="flex-1" />
      {of}
    </span>
  ) : (
    <span className="flex min-w-28 flex-col gap-1.5" data-progress>
      <span className="flex items-baseline gap-2">
        {percent}
        {of}
      </span>
      <ProgressBar value={value} />
    </span>
  );
}

function Dates({ p, today, icon = false }: { p: Project; today: string; icon?: boolean }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  if (!p.start_on && !p.due_on) return null;
  const late = isLate(p, today);
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-sm text-text">
      {icon ? <CalendarDays className="size-4 text-muted" aria-hidden="true" /> : null}
      {p.start_on ? <bdi>{formatDate(p.start_on, locale)}</bdi> : null}
      <ArrowRight className="size-3.5 text-muted rtl:rotate-180" aria-hidden="true" />
      {p.due_on ? (
        <bdi className={cn(late && 'font-semibold text-danger')}>
          {formatDate(p.due_on, locale)}
          {late ? <span className="sr-only"> {t('late')}</span> : null}
        </bdi>
      ) : null}
    </span>
  );
}
