'use client';
import { ChevronDown, Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { formatMoney, formatNumber } from '@/core/i18n/format';
import { barFill, kpiFigure, STATUS_TONE } from '@/modules/perf/pace';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/IconButton';
import { day, measureName, periodName, reportName, sectionName, typedNote } from '../export/outline';
import { addMonths, pickName, type IndicatorRow, type KpiRow, type Money, type Report, type Section } from '../types';
import { LinesDialog } from './LinesDialog';
import { FiguresDialog } from './FiguresDialog';
import { Changes } from './Changes';
import { useReportWords } from './words';

/**
 * The report itself: its sections in one card, numbered as they stand. It speaks the language of the provider around
 * it, so an Arabic copy reads right to left on an English screen, and it is what the PDF prints. A report of more than a
 * month keeps its sections closed but the last; on paper all are open. `people` holds the names a draft may give a line.
 */
export function Sheet({
  report,
  names,
  people,
}: {
  report: Report;
  names: Record<string, string>;
  /** Set while the reader may write on this draft: who a line may be given to. */
  people?: string[];
}) {
  const { t, locale } = useReportWords();
  const folds = report.kind.months > 1;
  const [open, setOpen] = useState<string[]>(report.sections.slice(-1).map((s) => s.id));
  const [editing, setEditing] = useState<string | null>(null);
  const edited = report.sections.find((s) => s.id === editing);
  const canEdit = (s: Section) =>
    !!people && !s.closed && (s.type === 'plan_indicators' ? !!s.data?.rows.length : 'lines' in (s.data ?? {}));
  return (
    <article
      className="min-w-0 rounded-xl border border-border bg-raised shadow-1 print:border-0 print:shadow-none"
      data-report-sheet
    >
      {/* the paper's own heading: on the screen the banner says it */}
      <header className="hidden border-b border-border pb-4 print:block">
        <p className="text-sm font-semibold text-muted">
          {reportName(report.kind, locale, t)} · {report.number ?? t('draft')}
        </p>
        <h1 className="py-1 text-3xl font-semibold leading-[1.5] text-strong">
          {periodName(report.kind, report.from, locale, t, false, report.year_start)}
        </h1>
        <p className="text-sm text-muted">
          {day(report.from, locale)} – {day(report.to, locale)}
          {report.issued_on
            ? ` · ${t('issuedOnBy', { day: day(report.issued_on, locale), name: names[report.issued_by ?? ''] ?? '—' })}`
            : ''}
        </p>
      </header>
      {report.corrects || report.replaced_by ? (
        <div className="flex flex-col gap-1 border-b border-border px-4 py-4 sm:px-5 print:px-0" data-report-version>
          {report.replaced_by ? (
            <p className="font-semibold text-strong">
              {t('replacedOn', {
                number: `\u2066${report.replaced_by.number}\u2069`,
                day: day(report.replaced_by.issued_on, locale),
              })}
            </p>
          ) : null}
          {report.corrects ? (
            <>
              <p className="font-semibold text-strong">
                {t('versionCorrects', { n: report.edition, number: `\u2066${report.corrects.number}\u2069` })}
              </p>
              <p className="whitespace-pre-line break-words">
                <span className="text-muted">{t('reason')}: </span>
                <bdi>{report.reason}</bdi>
              </p>
            </>
          ) : null}
        </div>
      ) : null}
      {report.sections.map((s, i) => {
        const name = sectionName(s, report.kind.months, locale, t);
        const on = !folds || open.includes(s.id);
        const title = (
          <>
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-pill bg-sel font-data text-sm font-semibold text-on-sel"
            >
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 break-words text-start text-lg font-semibold leading-6 text-strong">
              {name}
            </span>
          </>
        );
        return (
          <section
            key={s.id}
            aria-label={name}
            data-report-section={s.type}
            className="border-t border-border px-4 first-of-type:border-t-0 sm:px-5 print:px-0"
          >
            <div className="flex min-h-[60px] flex-wrap items-center gap-x-2 gap-y-1 py-2">
              <h2 className="flex min-w-0 flex-1 basis-48">
                {folds ? (
                  <button
                    type="button"
                    aria-expanded={on}
                    onClick={() => setOpen((o) => (on ? o.filter((x) => x !== s.id) : [...o, s.id]))}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    {title}
                    <HeadEnd s={s} />
                    <ChevronDown
                      className={cn('size-4 shrink-0 transition-transform print:hidden', on && 'rotate-180')}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">{title}</span>
                )}
              </h2>
              {folds ? null : <HeadEnd s={s} />}
              {canEdit(s) ? (
                <IconButton
                  label={t('editSection', { name })}
                  icon={<Pencil />}
                  size="sm"
                  className="print:hidden"
                  onClick={() => setEditing(s.id)}
                />
              ) : people && folds ? (
                // the arrows stay in one line, whether a section can be edited or not
                <span className="size-8 max-sm:size-11 print:hidden" />
              ) : null}
            </div>
            <div className={cn('pb-5', !on && 'hidden print:block')} data-report-body>
              <Body s={s} report={report} names={names} />
            </div>
          </section>
        );
      })}
      {report.corrects ? (
        <section
          aria-label={t('changes.from', { number: report.corrects.number })}
          className="border-t border-border px-4 py-4 sm:px-5 print:px-0"
        >
          <h2 className="pb-2 text-lg font-semibold leading-6 text-strong">
            {t('changes.from', { number: `\u2066${report.corrects.number}\u2069` })}
          </h2>
          <Changes report={report} changes={report.corrects.changes} names={names} />
        </section>
      ) : null}
      {edited && people && edited.type === 'plan_indicators' && edited.data ? (
        <FiguresDialog report={report} rows={edited.data.rows} onClose={() => setEditing(null)} />
      ) : null}
      {edited && people && edited.data && 'lines' in edited.data ? (
        <LinesDialog
          report={report}
          section={edited}
          name={sectionName(edited, report.kind.months, locale, t)}
          lines={edited.data.lines}
          people={people}
          names={names}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </article>
  );
}

function Count({ n, of }: { n: number; of?: string }) {
  const { locale } = useReportWords();
  return (
    <StatusChip tone="neutral">
      {of ? <span data-whose="department">{of} · </span> : null}
      <span className="font-data">{formatNumber(n, locale)}</span>
    </StatusChip>
  );
}

/** What stands at the end of a section's heading: how many, and how they are doing. */
function HeadEnd({ s }: { s: Section }) {
  const { t } = useReportWords();
  if (s.closed || !s.data) return null;
  if (s.type === 'kpi_pace' || s.type === 'plan_indicators') {
    const rows: { status: KpiRow['status'] }[] = s.data.rows;
    if (rows.length === 0) return null;
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        {(['on_track', 'at_risk', 'behind'] as const).map((k) => {
          const n = rows.filter((r) => r.status === k).length;
          return n ? (
            <StatusChip key={k} tone={STATUS_TONE[k]}>
              {t(`status.${k}`)} <span className="font-data">{n}</span>
            </StatusChip>
          ) : null;
        })}
        {s.type === 'plan_indicators' ? <Count n={rows.length} /> : null}
      </span>
    );
  }
  // the whole department's, whoever reads the report (V734)
  if (s.type === 'achievements') return <Count n={s.data.total} of={t('department')} />;
  if ('lines' in s.data) return <Count n={s.data.lines.length} />;
  if (s.type === 'results' || s.type === 'finance_summary') {
    const m = s.type === 'results' ? s.data.now : s.data;
    return Number(m.provisional.units) > 0 ? <StatusChip tone="warning">{t('provisional')}</StatusChip> : null;
  }
  return null;
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted">{children}</p>;

function Body({ s, report, names }: { s: Section; report: Report; names: Record<string, string> }) {
  const { t, locale } = useReportWords();
  if (s.closed || !s.data) return <Quiet>{t('closed')}</Quiet>;
  switch (s.type) {
    case 'results':
      return <Results now={s.data.now} before={s.data.before} report={report} />;
    case 'kpi_pace':
      return s.data.rows.length ? <Kpis rows={s.data.rows} names={names} /> : <Quiet>{t('none')}</Quiet>;
    case 'pipeline':
      return (
        <div className="flex flex-col gap-5">
          {s.data.as_of ? <Quiet>{t('asItStood', { day: day(s.data.as_of, locale) })}</Quiet> : null}
          {s.data.boards.map((board) => (
            <Table
              key={board.board}
              name={pickName(locale, board)}
              head={[t('cols.stage'), t('cols.cards'), t('cols.value'), t('cols.toNext')]}
              rows={board.stages.map((x) => ({
                key: x.stage,
                cells: [
                  pickName(locale, x),
                  formatNumber(x.count, locale),
                  formatMoney(Number(x.value_sar), locale),
                  x.next === null ? '—' : `${x.next}%`,
                ],
              }))}
            />
          ))}
        </div>
      );
    case 'achievements':
      return s.data.total === 0 ? (
        <Quiet>{t('none')}</Quiet>
      ) : (
        <>
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {s.data.categories.map((c) => (
              <li key={c.code} className="rounded-pill border border-border-strong px-2 text-sm leading-6">
                {pickName(locale, c)} <span className="font-data">{c.count}</span>
              </li>
            ))}
          </ul>
          <ul>
            {s.data.rows.map((a) => (
              <li key={a.id} className="flex break-inside-avoid items-start gap-3 py-1.5">
                <bdi className="min-w-0 flex-1 break-words font-medium text-strong">
                  {(locale === 'ar' && a.ar) || a.en}
                </bdi>
                <span className="shrink-0 text-sm text-muted">{day(a.on, locale)}</span>
              </li>
            ))}
          </ul>
        </>
      );
    case 'plan_indicators':
      return s.data.rows.length ? <Indicators rows={s.data.rows} /> : <Quiet>{t('none')}</Quiet>;
    case 'finance_summary':
      return (
        <Table
          head={[t('cols.month'), t('sources.revenue'), t('sources.cost'), t('sources.profit'), t('sources.bookings')]}
          rows={(s.data.months ?? []).map((m) => ({
            key: m.month_on,
            cells: [
              periodName({ months: 1, follows: 'department' }, m.month_on, locale, t),
              ...[m.revenue, m.cost, m.profit, m.units].map((v) => formatNumber(Number(v), locale)),
            ],
          }))}
        />
      );
    default:
      return s.data.lines.length === 0 ? (
        <Quiet>{t('none')}</Quiet>
      ) : (
        <ul>
          {s.data.lines.map((l, i) => (
            <li key={l.id ?? i} className="flex break-inside-avoid items-start gap-3 py-1.5" data-report-line>
              <span className="min-w-0 flex-1">
                <bdi className="block whitespace-pre-line break-words font-medium text-strong">{l.body}</bdi>
                {l.person_id ? <span className="block text-sm text-muted">{names[l.person_id] ?? '—'}</span> : null}
              </span>
              {l.on ? <span className="shrink-0 text-sm text-muted">{day(l.on, locale)}</span> : null}
              {s.type === 'challenges' ? (
                <StatusChip tone={l.open ? 'neutral' : 'success'}>{t(l.open ? 'open' : 'solved')}</StatusChip>
              ) : null}
            </li>
          ))}
        </ul>
      );
  }
}

/** The change on the same months a year before, as `+13.6%`; nothing when that year had none. */
export function change(now: number, before: number): string | null {
  if (!before) return null;
  const pct = Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
  return `\u2066${pct > 0 ? '+' : ''}${pct.toFixed(1)}%\u2069`;
}

function Results({ now, before, report }: { now: Money; before: Money; report: Report }) {
  const { t, locale } = useReportWords();
  const lastYear = periodName(
    report.kind,
    addMonths(report.from, -12),
    locale,
    t,
    true,
    addMonths(report.year_start, -12),
  );
  return (
    <dl className="grid grid-cols-2 gap-2">
      {(['revenue', 'cost', 'profit', 'units'] as const).map((k) => {
        const value = Number(now[k]);
        const delta = change(value, Number(before[k]));
        const subs = [
          k === 'profit' && Number(now.revenue) > 0
            ? t('ofRevenue', { pct: `${((value / Number(now.revenue)) * 100).toFixed(1)}%` })
            : null,
          delta ? t('onLastYear', { change: delta, period: lastYear }) : null,
        ].filter(Boolean);
        return (
          <div key={k} className="flex min-w-0 break-inside-avoid flex-col gap-0.5 rounded-lg bg-surface p-3">
            <dt className="text-xs font-medium text-muted">{t(k === 'units' ? 'sources.bookings' : `sources.${k}`)}</dt>
            <dd
              className="break-words font-data text-xl font-semibold text-strong tabular sm:text-2xl"
              data-report-tile={k}
            >
              {formatNumber(value, locale)}
            </dd>
            {subs.length ? <dd className="text-xs text-muted">{subs.join(' · ')}</dd> : null}
          </div>
        );
      })}
    </dl>
  );
}

function Bar({ status, pace, label }: { status: KpiRow['status']; pace: number | null; label: string }) {
  const fill = barFill(pace);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fill}
      className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-pressed"
    >
      <div
        className={cn(
          'h-full rounded-pill',
          {
            success: 'bg-success',
            warning: 'bg-warning',
            danger: 'bg-danger',
            info: 'bg-info',
            neutral: 'bg-border-strong',
          }[STATUS_TONE[status]],
        )}
        style={{ inlineSize: `${fill}%` }}
      />
    </div>
  );
}

/** Beside a name: the months nobody typed, and a figure that may still change. */
function TypedNote({ r }: { r: KpiRow | IndicatorRow }) {
  const { t } = useReportWords();
  const note = typedNote(r, t);
  return note ? (
    <span className="block text-xs font-normal text-muted" data-report-typed-note>
      {note}
    </span>
  ) : null;
}

function Kpis({ rows, names }: { rows: KpiRow[]; names: Record<string, string> }) {
  const { t, locale } = useReportWords();
  const shown = (r: KpiRow, v: number | null) =>
    r.measure === 'typed' ? kpiFigure(v, r, locale) : formatNumber(Number(v), locale);
  return (
    <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {rows.map((r) => {
        const name = measureName(r, locale, t);
        return (
          <li key={`${r.code}:${r.measure}`} className="flex break-inside-avoid flex-col gap-1.5">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 break-words font-medium text-strong">
                {name}
                <TypedNote r={r} />
              </span>
              <span className="shrink-0 text-sm text-muted">{r.person_id ? (names[r.person_id] ?? '') : ''}</span>
              <span className="shrink-0 font-data font-semibold text-strong">
                {r.pace === null ? '—' : `${r.pace}%`}
              </span>
            </span>
            <Bar status={r.status} pace={r.pace} label={name} />
            <span className="text-xs text-muted">{t('xOfY', { x: shown(r, r.actual), y: shown(r, r.target) })}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** A table whose figures stand at the end of their cells; on a phone it takes the page's width, never more. */
function Table({ name, head, rows }: { name?: string; head: string[]; rows: { key: string; cells: string[] }[] }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full max-sm:text-sm">
        {name ? <caption className="pb-1 text-start font-semibold text-strong">{name}</caption> : null}
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={cn('py-2 ps-2 text-xs font-medium text-muted first:ps-0', i ? 'text-end' : 'text-start')}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="break-inside-avoid border-t border-border">
              {r.cells.map((c, i) => (
                <td
                  key={i}
                  className={cn('py-2.5 ps-2 first:ps-0', i ? 'text-end font-data tabular' : 'break-words text-strong')}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Indicators({ rows }: { rows: IndicatorRow[] }) {
  const { t, locale } = useReportWords();
  const figure = (r: IndicatorRow, v: number | null) =>
    v === null ? '—' : `${formatNumber(Number(v), locale)}${r.percent ? '%' : ''}`;
  return (
    <ul>
      <li
        aria-hidden="true"
        className="grid grid-cols-[minmax(0,2fr)_1fr_1fr_1.4fr_6.5rem] gap-3 py-2 text-xs font-medium text-muted max-sm:hidden print:grid"
      >
        <span>{t('cols.indicator')}</span>
        <span className="text-end">{t('cols.target')}</span>
        <span className="text-end">{t('cols.actual')}</span>
        <span>{t('cols.pace')}</span>
        <span>{t('cols.status')}</span>
      </li>
      {rows.map((r) => {
        const name = measureName(r, locale, t);
        return (
          <li
            key={r.id}
            data-report-indicator={r.source}
            className="grid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-border py-2.5 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1.4fr_6.5rem] print:grid-cols-[minmax(0,2fr)_1fr_1fr_1.4fr_6.5rem]"
          >
            <span className="min-w-0 break-words text-strong">
              {name}
              <TypedNote r={r} />
            </span>
            {r.hidden ? (
              <span className="text-sm text-muted sm:col-span-4">{t('closed')}</span>
            ) : (
              <>
                <span className="font-data tabular max-sm:hidden sm:text-end print:block">{figure(r, r.target)}</span>
                <span className="font-data tabular max-sm:hidden sm:text-end print:block">{figure(r, r.actual)}</span>
                <span className="flex items-center gap-2 max-sm:order-4 max-sm:col-span-2">
                  <span className="text-xs text-muted sm:hidden print:hidden">
                    {t('xOfY', { x: figure(r, r.actual), y: figure(r, r.target) })}
                  </span>
                  <span className="w-11 shrink-0 font-data font-semibold text-strong">
                    {r.pace === null ? '—' : `${r.pace}%`}
                  </span>
                  <Bar status={r.status} pace={r.pace} label={name} />
                </span>
                <span>
                  <StatusChip tone={STATUS_TONE[r.status]}>{t(`status.${r.status}`)}</StatusChip>
                </span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
