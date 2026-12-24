'use client';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate } from '@/core/i18n/format';
import { cn } from '@/ui/cn';
import { AppraisalBanner } from './AppraisalBanner';
import { AppraisalTabs } from './AppraisalTabs';
import { PageTrail } from '@/ui/shell/PageGroup';

const day = (d: string, locale: 'en' | 'ar') =>
  formatDate(`${d}T12:00:00+03:00`, locale, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The one header of the Evidence and Scoring tabs (V732): whose appraisal, the page's name once, the cycle with its
 * dates, the cycle switch at the end edge, and the tab row under it.
 */
export function AppraisalHeader({
  tab,
  who,
  cycle,
  cycles,
}: {
  tab: 'evidence' | 'scoring';
  /** Whose appraisal the tab shows: a person's name, my team, everyone. */
  who: string;
  /** The cycle on screen; null when none has been opened. */
  cycle: { name: string; from: string; to: string } | null;
  cycles: { key: string; name: string; href: string; on: boolean }[];
}) {
  const t = useTranslations('pages.appraisal');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  return (
    <>
      <PageTrail page="appraisal" label={tc('nav.appraisal')} />
      <AppraisalBanner
        eyebrow={<bdi data-appraisal-who>{who}</bdi>}
        title={tc('nav.appraisal')}
        sub={
          cycle ? (
            <span data-appraisal-cycle={cycle.name}>
              {t('cycleOf', { label: cycle.name, from: day(cycle.from, locale), to: day(cycle.to, locale) })}
            </span>
          ) : undefined
        }
      >
        {cycles.length > 1 ? (
          <div
            className="flex flex-wrap gap-1 rounded-pill bg-raised p-1 shadow-1"
            role="group"
            aria-label={t('cycle')}
            data-appraisal-cycles
          >
            {cycles.map((c) => (
              <Link
                key={c.key}
                href={c.href}
                aria-current={c.on ? 'true' : undefined}
                className={cn(
                  'flex min-h-9 items-center rounded-pill px-4 font-data text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-focus max-sm:min-h-11',
                  c.on ? 'bg-primary text-on-primary' : 'text-strong hover:bg-pressed',
                )}
              >
                {c.name}
              </Link>
            ))}
          </div>
        ) : null}
      </AppraisalBanner>
      <AppraisalTabs value={tab} />
    </>
  );
}
