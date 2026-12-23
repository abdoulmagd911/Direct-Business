import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { AppraisalEvidence } from '@/modules/appraisal/screens/AppraisalEvidence';
import { CYCLE_DAY, PERSON_ID, type AppraisalEvidence as Evidence } from '@/modules/appraisal/types';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.appraisal');

/**
 * The appraisal, first version (Landing 62; V666): one read of `api.appraisal_evidence` for the person and the cycle
 * in the address — the reader's own and the current Riyadh cycle when none is named, which the database decides. A
 * person with no level on the appraisal, or a person the reader may not look at (V96: the person, their direct
 * manager and an admin only), gets the refusal under the page's name.
 */
export default async function AppraisalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const person = typeof q.person === 'string' && PERSON_ID.test(q.person) ? q.person : '';
  const cycle = typeof q.cycle === 'string' && CYCLE_DAY.test(q.cycle) ? q.cycle : '';
  const what = t('nav.appraisal');
  const refused = (
    <Page page="appraisal" title={what}>
      <PageHeader title={what} />
      <DataState
        kind="no-access"
        what={what}
        // a named person's appraisal is closed to the reader, not Appraisal (V731)
        message={t('state.noAccess', { what: person ? t('pages.appraisal.thisPersons') : what })}
        back={person ? { href: '/appraisal', label: t('pages.appraisal.backToMine') } : undefined}
      />
    </Page>
  );
  if ((me.levels.appraisal ?? 'none') === 'none') return refused;
  const read = await (
    serverRpc('appraisal_evidence', {
      ...(person ? { p_person: person } : {}),
      ...(cycle ? { p_cycle: cycle } : {}),
    }) as Promise<unknown>
  ).then(
    (r) => ({ answer: r as Evidence }),
    (e: { kind?: string }): 'refused' | 'failed' =>
      e.kind === 'NotFound' || e.kind === 'PermissionDenied' ? 'refused' : 'failed',
  );
  if (read === 'refused') return refused;
  if (read === 'failed')
    return (
      <Page page="appraisal" title={what}>
        <PageHeader title={what} />
        <DataState kind="failed" what={what} message={t('state.failed', { what })} />
      </Page>
    );
  const { answer } = read;
  return (
    <Page page="appraisal" title={what}>
      <AppraisalEvidence answer={answer} cycle={cycle || answer.cycle.start} person={person} />
    </Page>
  );
}
