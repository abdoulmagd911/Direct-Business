import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { APPRAISAL_ID, type Appraisal } from '@/modules/appraisal/scoring';
import { AppraisalRecord } from '@/modules/appraisal/screens/AppraisalRecord';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.appraisal');

/**
 * One appraisal (Landing 62c; V668, V96): one read of `api.appraisal_get`. Anyone who is not the person, their direct
 * manager or an admin is told there is no such page under the page's own name — the database decides.
 */
export default async function AppraisalRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me, t] = await Promise.all([params, requireMe(), getTranslations()]);
  const what = t('nav.appraisal');
  const state = (kind: 'no-access' | 'failed') => (
    <Page page="appraisal" title={what}>
      <PageHeader title={what} crumbs={[{ label: what, href: '/appraisal/scoring' }]} />
      <DataState
        kind={kind}
        what={what}
        // this one appraisal is closed to the reader, not Appraisal (V731)
        message={
          kind === 'failed' ? t('state.failed', { what }) : t('state.noAccess', { what: t('pages.appraisal.thisOne') })
        }
        back={{ href: '/appraisal', label: t('pages.appraisal.backToMine') }}
      />
    </Page>
  );
  if ((me.levels.appraisal ?? 'none') === 'none' || !APPRAISAL_ID.test(id)) return state('no-access');
  const read = await (serverRpc('appraisal_get', { p_id: id }) as Promise<unknown>).then(
    (r) => ({ a: r as Appraisal }),
    (e: { kind?: string }): 'refused' | 'failed' =>
      e.kind === 'NotFound' || e.kind === 'PermissionDenied' ? 'refused' : 'failed',
  );
  if (read === 'refused') return state('no-access');
  if (read === 'failed') return state('failed');
  return (
    <Page page="appraisal" title={read.a.person.full_name_en}>
      <AppraisalRecord a={read.a} />
    </Page>
  );
}
