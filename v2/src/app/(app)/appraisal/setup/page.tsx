import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { AppraisalSetup } from '@/modules/appraisal/screens/AppraisalSetup';
import { SETUP_TABS, setupOf, type SetupTab } from '@/modules/appraisal/setup';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.appraisal');

/**
 * The appraisal's Set-up view (Landing 62d; V669): one read of `api.appraisal_setup` — the starting values, the grade
 * bands, the points tables, the templates and the cycles. Full on Appraisal only: anyone else is told they have no
 * access, by the page and by the database. The part in the address is shown when it is one of the five; else Cycles.
 */
export default async function AppraisalSetupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const what = t('nav.appraisal');
  // the set-up is what is closed, not Appraisal, which the person has: it is named, with the way back (V731)
  const setUp = t('pages.appraisal.setup.whole');
  const state = (kind: 'no-access' | 'failed') => (
    <Page page="appraisal" title={what}>
      <PageHeader title={setUp} />
      <DataState
        kind={kind}
        what={setUp}
        message={t(kind === 'failed' ? 'state.failed' : 'state.noAccess', { what: setUp })}
        back={{ href: '/appraisal', label: t('pages.appraisal.backToMine') }}
      />
    </Page>
  );
  if ((me.levels.appraisal ?? 'none') !== 'full') return state('no-access');
  const read = await (serverRpc('appraisal_setup', {} as never) as Promise<unknown>).then(
    (r) => setupOf(r) ?? ('failed' as const),
    (e: { kind?: string }): 'refused' | 'failed' =>
      e.kind === 'NotFound' || e.kind === 'PermissionDenied' ? 'refused' : 'failed',
  );
  if (read === 'refused') return state('no-access');
  if (read === 'failed') return state('failed');
  const asked = typeof q.part === 'string' ? q.part : '';
  const part = (SETUP_TABS as readonly string[]).includes(asked) ? (asked as SetupTab) : 'cycles';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  return (
    <Page page="appraisal" title={what}>
      <AppraisalSetup setup={read} part={part} today={today} />
    </Page>
  );
}
