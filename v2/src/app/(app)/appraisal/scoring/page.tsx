import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { APPRAISAL_ID, type Home } from '@/modules/appraisal/scoring';
import { AppraisalScoring } from '@/modules/appraisal/screens/AppraisalScoring';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.appraisal');

/**
 * The appraisal's Scoring tab (Landing 62c; V668): one read of `api.appraisal_home` — the cycles, the appraisals the
 * reader may open and who they may start one for. The cycle in the address is used when it is one of them; with none
 * named, the open cycle that holds today (Riyadh), else the newest.
 */
export default async function AppraisalScoringPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const what = t('nav.appraisal');
  const state = (kind: 'no-access' | 'failed') => (
    <Page page="appraisal" title={what}>
      <PageHeader title={what} />
      <DataState kind={kind} what={what} message={t(kind === 'failed' ? 'state.failed' : 'state.noAccess', { what })} />
    </Page>
  );
  if ((me.levels.appraisal ?? 'none') === 'none') return state('no-access');
  const read = await (serverRpc('appraisal_home', {} as never) as Promise<unknown>).then(
    (r) => ({ home: r as Home }),
    (e: { kind?: string }): 'refused' | 'failed' =>
      e.kind === 'NotFound' || e.kind === 'PermissionDenied' ? 'refused' : 'failed',
  );
  if (read === 'refused') return state('no-access');
  if (read === 'failed') return state('failed');
  const { home } = read;
  const asked = typeof q.cycle === 'string' && APPRAISAL_ID.test(q.cycle) ? q.cycle : '';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  const cycle =
    home.cycles.find((c) => c.id === asked) ??
    home.cycles.find((c) => c.status === 'open' && c.starts_on <= today && today <= c.ends_on) ??
    home.cycles[0];
  return (
    <Page page="appraisal" title={what}>
      <AppraisalScoring home={home} cycle={cycle?.id ?? ''} me={me.person} />
    </Page>
  );
}
