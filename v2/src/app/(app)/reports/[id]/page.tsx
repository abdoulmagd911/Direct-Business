import { ChevronLeft } from 'lucide-react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { DayBanner } from '@/modules/my-day/screens/DayBanner';
import { nameOf, type OrgAnswer } from '@/modules/org/types';
import { day, outlineOf, periodName, reportName, type Speak } from '@/modules/reports/export/outline';
import { ChangedSince } from '@/modules/reports/screens/Changes';
import { ExportCard, ReportCard } from '@/modules/reports/screens/ReportCards';
import { Sheet } from '@/modules/reports/screens/Sheet';
import { placeOf, type Report, type ReportsAnswer } from '@/modules/reports/types';
import { buttonVariants } from '@/ui/button-variants';
import { StatusChip } from '@/ui/Chip';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.reports');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One numbered report (Landing 79, boards 47 and 50). The sheet speaks the language asked for in the address — the
 * page's own when none is, or when the kind does not offer it — and the rest of the page stays in the reader's.
 */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, q, me, tc] = await Promise.all([params, searchParams, requireMe(), getTranslations()]);
  const locale = (await getLocale()) as 'en' | 'ar';
  const title = tc('nav.reports');
  if ((me.levels.reports ?? 'none') === 'none')
    return (
      <Page page="reports" title={title}>
        {null}
      </Page>
    );
  if (!UUID.test(id)) notFound();
  const [read, org] = await Promise.all([
    serverRpc('report', { p_id: id }).catch((e: { key?: string }) => {
      if (e.key === 'common.not_found') return null;
      throw e;
    }),
    serverRpc('org', {}).catch(() => null),
  ]);
  if (!read) notFound();
  const report = read as unknown as Report;
  const people = report.can_write ? ((await serverRpc('reports', {})) as unknown as ReportsAnswer).people : [];

  const offered = { en: report.kind.english, ar: report.kind.arabic };
  const wanted = q.lang === 'en' || q.lang === 'ar' ? q.lang : locale;
  const lang = offered[wanted] ? wanted : offered.en ? 'en' : 'ar';
  const namesIn = (l: 'en' | 'ar') =>
    Object.fromEntries(((org as unknown as OrgAnswer | null)?.people ?? []).map((p) => [p.id, nameOf(p, l)]));
  const names = namesIn(locale);
  // the sheet's own words only: the rest of the catalog stays on the server
  const own = (await import(`../../../../../messages/${lang}.json`)).default.pages.numberedReports;
  const messages = { pages: { numberedReports: own } };
  const say = createTranslator({
    locale: lang,
    messages,
    namespace: 'pages.numberedReports' as never,
  }) as unknown as Speak;
  const sheetNames = lang === locale ? names : namesIn(lang);
  const outline = outlineOf(report, lang, say, (p) => (p ? (sheetNames[p] ?? '—') : '—'));

  const t = (await getTranslations('pages.numberedReports')) as unknown as Speak;
  const sheet = (
    <Sheet report={report} names={sheetNames} people={report.can_write && lang === locale ? people : undefined} />
  );
  return (
    <Page page="reports" title={title}>
      <DayBanner
        eyebrow={`${title} · ${reportName(report.kind, locale, t)}`}
        heading={periodName(report.kind, report.from, locale, t, false, report.year_start)}
        line={`${day(report.from, locale)} – ${day(report.to, locale)} · ${t(`yearLine.${report.kind.follows}`, {
          year: placeOf(report.kind, report.from, report.year_start).year,
        })}`}
      >
        <StatusChip tone="neutral" className="bg-raised text-strong">
          <bdi className="font-data" data-report-number>
            {report.number ?? t('draft')}
          </bdi>
        </StatusChip>
        {report.edition > 1 ? (
          <StatusChip tone="neutral" className="bg-raised text-strong">
            {t('versionN', { n: report.edition })}
          </StatusChip>
        ) : null}
        {report.replaced_by ? <StatusChip tone="warning">{t('replaced')}</StatusChip> : null}
        <Link href="/reports" className={`${buttonVariants({ variant: 'secondary', size: 'sm' })} max-sm:h-11`}>
          <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
          {t('title')}
        </Link>
      </DayBanner>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <ChangedSince report={report} names={names} />
          <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} className="min-w-0">
            {lang === locale ? (
              sheet
            ) : (
              <NextIntlClientProvider locale={lang} messages={messages} timeZone="Asia/Riyadh">
                {sheet}
              </NextIntlClientProvider>
            )}
          </div>
        </div>
        <aside className="flex min-w-0 flex-col gap-4">
          <ReportCard report={report} people={people} names={names} />
          <ExportCard report={report} outline={outline} lang={lang} print={q.print === '1'} />
        </aside>
      </div>
    </Page>
  );
}
