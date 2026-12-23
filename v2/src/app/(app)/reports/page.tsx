import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { nameOf, type OrgAnswer } from '@/modules/org/types';
import { EditReports } from '@/modules/reports/screens/EditReports';
import { ReportsList } from '@/modules/reports/screens/ReportsList';
import { listHref, type ListAsked, type ReportsAnswer, type SetUpAnswer } from '@/modules/reports/types';
import { riyadhDay } from '@/modules/tasks/rules';
import { DataState } from '@/ui/DataState';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.reports');

/**
 * Reports: the year's numbered reports (Landing 79) — the kind, the status, who issued and the saved view stand in the
 * address; `edit=1` opens the set-up for an admin. The monthly summary that stood here moved to /reports/summary.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t, locale] = await Promise.all([searchParams, requireMe(), getTranslations(), getLocale()]);
  const one = (k: string) => (typeof q[k] === 'string' && q[k] ? q[k] : null);
  // a kept link to a month's summary still opens it
  if (one('month')) redirect(`/reports/summary?month=${encodeURIComponent(one('month')!)}`);
  const open = (me.levels.reports ?? 'none') !== 'none';
  const year = /^20\d{2}$/.test(one('year') ?? '') ? { p_year: Number(one('year')) } : {};
  const [read, org] = await Promise.all([
    open ? serverRpc('reports', year).catch(() => null) : null,
    open ? serverRpc('org', {}).catch(() => null) : null,
  ]);
  const answer = read as unknown as ReportsAnswer | null;
  const setUp =
    answer?.can_set_up && one('edit') ? ((await serverRpc('report_setup', {})) as unknown as SetUpAnswer) : null;
  const status = one('status');
  const asked: ListAsked = {
    kind: answer?.kinds.some((k) => k.id === one('kind')) ? one('kind') : null,
    status: status === 'draft' || status === 'issued' ? status : null,
    by: one('by'),
    view: one('view'),
  };
  const people = Object.fromEntries(
    ((org as unknown as OrgAnswer | null)?.people ?? []).map((p) => [p.id, nameOf(p, locale as 'en' | 'ar')]),
  );
  return (
    <Page page="reports" title={t('nav.reports')}>
      {answer ? (
        <ReportsList answer={answer} asked={asked} people={people} today={riyadhDay(new Date())} />
      ) : (
        <DataState kind="failed" message={t('state.failed', { what: t('nav.reports') })} />
      )}
      {answer && setUp ? <EditReports setUp={setUp} back={listHref(answer.year, asked)} /> : null}
    </Page>
  );
}
