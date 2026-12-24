'use client';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { command } from '@/core/commands/command';
import { DayBanner } from '@/modules/my-day/screens/DayBanner';
import { Pills } from '@/modules/overview/screens/Pills';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { buttonVariants } from '@/ui/button-variants';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { ExportButton } from '@/ui/ExportButton';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { useSheetWords } from '@/core/export/use-sheet-words';
import { reportsSheet } from '../export/list';
import { day, outlineOf, periodName, reportName } from '../export/outline';
import { readReport } from '../save';
import {
  FORMATS,
  listHref,
  pickName,
  type Format,
  type Kind,
  type ListAsked,
  type ReportRow,
  type ReportsAnswer,
} from '../types';
import { download } from './download';
import { NewReport } from './NewReport';
import { ReportsTabs } from './ReportsTabs';
import { StatusPill } from './StatusPill';
import { useReportWords } from './words';

type SortKey = 'number' | 'report' | 'status' | 'issued' | 'by';
const PHONE_ROWS = 8;

/**
 * Issued reports (Landing 79, boards 46, 51 and 52): the year's numbered reports, drafts first, each opening its page.
 * The kinds are the tabs; the status, who issued and a saved view narrow the list, and all of it stands in the address.
 */
export function ReportsList({
  answer,
  asked,
  people,
  today,
}: {
  answer: ReportsAnswer;
  asked: ListAsked;
  people: Record<string, string>;
  today: string;
}) {
  const { t, locale } = useReportWords();
  const tc = useTranslations();
  const router = useRouter();
  const me = useMe();
  const words = useCommandWords();
  const sheetWords = useSheetWords();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean } | null>(null);
  const { year, rows } = answer;
  const kindOf = new Map(answer.kinds.map((k) => [k.id, k]));
  const person = (id: string | null) => (id ? (people[id] ?? '—') : '—');
  const { view, ...filters } = asked;
  const go = (a: Partial<ListAsked>) => router.push(listHref(year, a), { scroll: false });

  const issued = rows.filter((r) => r.status === 'issued' && !r.replaced);
  const found = rows.filter(
    (r) =>
      (!asked.kind || r.kind_id === asked.kind) &&
      (!asked.status || r.status === asked.status) &&
      (!asked.by || (r.status === 'issued' && r.person_id === asked.by)),
  );
  const nameOfRow = (r: ReportRow, k: Kind) =>
    `${reportName(k, locale, t)} · ${periodName(k, r.from, locale, t, true, r.year_start)}`;
  const valueOf = (r: ReportRow, key: SortKey): string => {
    if (key === 'number') return r.number ?? '';
    if (key === 'report') return `${kindOf.get(r.kind_id)?.months.toString().padStart(2, '0')}${r.from}`;
    if (key === 'status') return r.status;
    if (key === 'issued') return r.issued_on ?? r.due_on;
    return r.status === 'issued' ? person(r.person_id) : '';
  };
  const shown = sort
    ? [...found].sort((a, b) => valueOf(a, sort.key).localeCompare(valueOf(b, sort.key), locale) * (sort.down ? -1 : 1))
    : found;

  const save = (r: ReportRow, format: Format) => {
    if (format === 'pdf') return router.push(`/reports/${r.id}?print=1`);
    return command(words(t('downloaded', { number: r.number ?? '' })), async () => {
      const report = await readReport(r.id);
      download(format, outlineOf(report, locale, t, person), report.number);
      return {};
    });
  };
  const downloads = (r: ReportRow, k: Kind) => {
    const formats = r.status === 'issued' ? FORMATS.filter((f) => k[f]) : [];
    if (formats.length === 0) return null;
    return (
      <Menu>
        <MenuTrigger asChild>
          <IconButton
            label={t('downloadOf', { number: r.number ?? '' })}
            icon={<Download />}
            className="relative z-10"
          />
        </MenuTrigger>
        <MenuContent align="end">
          {formats.map((f) => (
            <MenuItem key={f} onSelect={() => void save(r, f)} data-report-download={f}>
              {t(`formats.${f}`)}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    );
  };

  const count = (kind: string | null) => rows.filter((r) => !kind || r.kind_id === kind).length;
  const fixed = [
    { key: 'all', label: `${tc('common.all')} ${count(null)}` },
    ...answer.kinds.map((k) => ({ key: k.id, label: `${pickName(locale, k)} ${count(k.id)}` })),
  ];
  const issuers = [...new Set(rows.filter((r) => r.status === 'issued').map((r) => r.person_id))];
  const filter = (
    label: string,
    value: string | null,
    options: { value: string; label: string }[],
    set: (v: string | null) => void,
  ) => (
    <Menu>
      <MenuTrigger asChild>
        <Button size="sm" className={cn(value ? 'border-sel max-sm:h-11' : 'max-sm:hidden')}>
          {value ? `${label}: ${options.find((o) => o.value === value)?.label ?? value}` : label}
          <ChevronDown aria-hidden="true" />
        </Button>
      </MenuTrigger>
      <MenuContent>
        {[{ value: null, label: tc('common.all') }, ...options].map((o) => (
          <MenuItem key={o.value ?? ''} onSelect={() => set(o.value)}>
            <span className="flex-1">{o.label}</span>
            {o.value === value ? <Check className="size-4" aria-hidden="true" /> : null}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
  const head = (key: SortKey, label: string) => {
    const on = sort?.key === key;
    const Icon = !on ? ChevronsUpDown : sort.down ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        aria-sort={!on ? 'none' : sort.down ? 'descending' : 'ascending'}
        className="px-2 text-start first:ps-3"
      >
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-sm px-2 text-xs font-semibold text-muted hover:text-strong focus-visible:outline-2 focus-visible:outline-focus"
          onClick={() => setSort(on && sort.down ? null : { key, down: on })}
        >
          {label}
          <Icon className="size-3.5" aria-hidden="true" />
        </button>
      </th>
    );
  };
  const number = (r: ReportRow) =>
    r.number ? (
      <bdi className="font-data font-semibold text-strong">{r.number}</bdi>
    ) : (
      <span className="text-muted">
        {r.edition > 1 ? `${t('noNumber')} · ${t('versionN', { n: r.edition })}` : t('noNumber')}
      </span>
    );
  const when = (r: ReportRow) => (r.issued_on ? day(r.issued_on, locale) : t('due', { day: day(r.due_on, locale) }));
  const edit = answer.can_set_up ? (
    <Link
      href={`${listHref(year, asked)}&edit=1`}
      scroll={false}
      className={cn(buttonVariants({ variant: 'secondary' }), 'max-sm:h-11 max-sm:w-full')}
      data-reports-edit
    >
      <SlidersHorizontal aria-hidden="true" />
      {t('editSections')}
    </Link>
  ) : null;
  return (
    <>
      <DayBanner
        eyebrow={tc('nav.reports')}
        heading={t('title')}
        line={t('issuedIn', { count: issued.length, year: String(year) })}
      >
        <Pills
          label={t('year')}
          items={answer.years.map((y) => ({
            key: String(y),
            label: String(y),
            href: listHref(y, filters),
            on: y === year,
          }))}
        />
      </DayBanner>
      <ReportsTabs value="reports" />
      <div className="flex flex-wrap items-center gap-2">
        <SavedViewsBar
          page="reports"
          fixed={fixed}
          current={view ?? (asked.status || asked.by ? '' : (asked.kind ?? 'all'))}
          query={filters}
          onOpen={(v) =>
            go(v.query ? { ...(v.query as Partial<ListAsked>), view: v.key } : { kind: v.key === 'all' ? null : v.key })
          }
          canShare={me.levels.reports === 'full'}
        >
          <ExportButton
            name="reports"
            filtered={answer.years.length > 1 || found.length < rows.length}
            read={(everything) => reportsSheet(sheetWords, t, person, answer, everything ? null : shown)}
          />
        </SavedViewsBar>
        {filter(
          t('cols.status'),
          asked.status,
          (['draft', 'issued'] as const).map((s) => ({ value: s, label: t(s) })),
          (status) => go({ ...filters, status: status as ListAsked['status'] }),
        )}
        {issuers.length > 0
          ? filter(
              t('issuedBy'),
              asked.by,
              issuers.map((id) => ({ value: id, label: person(id) })),
              (by) => go({ ...filters, by }),
            )
          : null}
        <div className="ms-auto flex items-center gap-2 max-sm:ms-0 max-sm:w-full">
          <span className="max-sm:hidden">{edit}</span>
          {answer.can_write && answer.kinds.some((k) => k.shown) ? (
            <Button
              variant="primary"
              className="max-sm:h-11 max-sm:w-full"
              icon={<Plus aria-hidden="true" />}
              onClick={() => setAdding(true)}
            >
              {t('newReport')}
            </Button>
          ) : null}
        </div>
      </div>
      {found.length === 0 ? (
        <DataState kind="empty" message={rows.length ? t('noneFound') : t('noneIn', { year: String(year) })} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-raised shadow-1">
          <table className="w-full text-start max-lg:hidden" data-reports-table>
            <thead className="border-b border-border">
              <tr>
                {head('number', t('number'))}
                {head('report', t('cols.report'))}
                {head('status', t('cols.status'))}
                {head('issued', t('issued'))}
                {head('by', t('issuedBy'))}
                <td />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const k = kindOf.get(r.kind_id)!;
                return (
                  <tr
                    key={r.id}
                    data-report-row={r.id}
                    className="relative border-t border-border first:border-t-0 hover:bg-surface [&>td]:px-4 [&>td]:py-2.5"
                  >
                    <td className="whitespace-nowrap">{number(r)}</td>
                    <td>
                      <Link
                        href={`/reports/${r.id}`}
                        className="font-medium text-strong after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                      >
                        {nameOfRow(r, k)}
                      </Link>
                      <span className="block text-sm text-muted">{t('sectionsCount', { count: r.sections })}</span>
                    </td>
                    <td>
                      <StatusPill status={r.status} replaced={r.replaced} />
                    </td>
                    <td className={cn('whitespace-nowrap', !r.issued_on && 'text-muted')}>{when(r)}</td>
                    <td>
                      {r.status === 'issued' ? (
                        <span className="inline-flex items-center gap-2 font-medium text-strong">
                          <Avatar person={{ displayName: person(r.person_id) }} size="sm" decorative />
                          {person(r.person_id)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="w-px">
                      <span className="flex items-center justify-end gap-1">
                        {downloads(r, k)}
                        <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="lg:hidden" data-reports-cards>
            {shown.slice(0, all ? undefined : PHONE_ROWS).map((r) => {
              const k = kindOf.get(r.kind_id)!;
              return (
                <li
                  key={r.id}
                  data-report-row={r.id}
                  className="relative flex flex-col gap-1 border-t border-border p-4 first:border-t-0"
                >
                  <span className="flex items-center gap-2">
                    <Link
                      href={`/reports/${r.id}`}
                      className="min-w-0 flex-1 text-lg font-medium leading-6 text-strong after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                    >
                      {nameOfRow(r, k)}
                    </Link>
                    <StatusPill status={r.status} replaced={r.replaced} />
                  </span>
                  <span className="flex min-h-11 items-center gap-1 text-sm">
                    <span className="min-w-0 flex-1">
                      {number(r)} · {when(r)}
                      {r.status === 'issued' ? ` · ${person(r.person_id)}` : ''}
                    </span>
                    {downloads(r, k)}
                  </span>
                </li>
              );
            })}
            {!all && shown.length > PHONE_ROWS ? (
              <li className="border-t border-border px-4">
                <Button variant="link" className="min-h-12" onClick={() => setAll(true)}>
                  {t('showMore', { count: shown.length - PHONE_ROWS })}
                </Button>
              </li>
            ) : null}
          </ul>
        </div>
      )}
      {edit ? <div className="sm:hidden">{edit}</div> : null}
      {adding ? <NewReport answer={answer} people={people} today={today} onClose={() => setAdding(false)} /> : null}
    </>
  );
}
