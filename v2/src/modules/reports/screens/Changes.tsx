'use client';
import { ChevronDown } from 'lucide-react';
import { changesOf, partlyClosed } from '../export/outline';
import type { Change, Report } from '../types';
import { useReportWords } from './words';

/** What changed, a plain line for each thing under the section it stands in (V773). */
export function Changes({
  report,
  changes,
  names,
}: {
  report: Report;
  changes: Change[];
  names: Record<string, string>;
}) {
  const { t, locale } = useReportWords();
  const groups = changesOf(changes, report.kind.months, locale, t, (id) => names[id ?? ''] ?? '—');
  return (
    <div className="flex flex-col gap-3" data-report-changes>
      {groups.length === 0 ? <p className="text-muted">{t('changes.none')}</p> : null}
      {groups.map((g) => (
        <div key={g.key} className="break-inside-avoid">
          <h3 className="font-semibold text-strong">{g.title}</h3>
          <ul>
            {g.lines.map((l, i) => (
              <li key={i} className="break-words py-0.5" data-report-change>
                <bdi className="whitespace-pre-line">{l}</bdi>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {partlyClosed(report) ? <p className="text-sm text-muted">{t('changes.closed')}</p> : null}
    </div>
  );
}

/** On an issued report that still stands: what the same pages say today. Nothing when they say the same. */
export function ChangedSince({ report, names }: { report: Report; names: Record<string, string> }) {
  const { t } = useReportWords();
  if (!report.since?.length) return null;
  return (
    <details className="group mb-4 rounded-xl border border-border bg-raised px-4 shadow-1 sm:px-5" data-report-since>
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-2 font-semibold text-strong focus-visible:outline-2 focus-visible:outline-focus">
        {t('changes.since', { count: report.since.length })}
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-4">
        <Changes report={report} changes={report.since} names={names} />
      </div>
    </details>
  );
}
