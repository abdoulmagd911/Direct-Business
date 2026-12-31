'use client';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import type { AppraisalListed } from '../scoring';

/**
 * A person's appraisals on their own page (V900; V96: the person, their manager and admins): one line for each the
 * reader may open, the latest cycle first — its days, then the locked result, or the step it stands on.
 */
export function PersonAppraisals({ rows }: { rows: AppraisalListed[] }) {
  const t = useTranslations('pages.appraisal');
  const locale = useLocale() as 'en' | 'ar';
  const day = (d: string) =>
    formatDate(`${d}T12:00:00+03:00`, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  if (!rows.length) return <DataState kind="empty" message={t('noneHere')} />;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-raised shadow-1" data-person-appraisals>
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4" data-person-appraisal={r.id}>
          <span className="flex min-w-0 flex-1 basis-36 flex-col gap-0.5">
            <Link href={`/appraisal/${r.id}`} className="font-medium text-link hover:underline">
              <bdi>{r.cycle}</bdi>
            </Link>
            {r.starts_on && r.ends_on ? (
              <span className="text-sm text-muted">
                {day(r.starts_on)} – {day(r.ends_on)}
              </span>
            ) : null}
          </span>
          {r.final_pct_locked !== null ? (
            <span className="font-data font-semibold text-strong" data-person-appraisal-result>
              {`${formatNumber(r.final_pct_locked, locale, { maximumFractionDigits: 2 })}%`}
            </span>
          ) : null}
          <StatusChip tone={r.step === 'locked' ? 'success' : 'neutral'}>
            {r.final_pct_locked !== null && r.grade_locked ? (
              <bdi>{r.grade_locked}</bdi>
            ) : r.step_name ? (
              locale === 'ar' ? (
                r.step_name.title_ar
              ) : (
                r.step_name.title_en
              )
            ) : (
              t(`step.${r.step}`)
            )}
          </StatusChip>
        </li>
      ))}
    </ul>
  );
}
