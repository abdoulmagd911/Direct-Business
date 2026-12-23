import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { PERSON_ID } from '@/modules/appraisal/types';
import { CareerView } from '@/modules/career/screens/CareerView';
import type { CareerView as View } from '@/modules/career/types';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.career');

/**
 * Achievements → Career view (Landing 75, V673): one read of api.career_view for the person in the address, the reader
 * when none is named. A person the reader may not look at, and a reader with no level on the view or on Appraisal, get
 * the refusal under the page's name — never whether such a person exists.
 */
export default async function CareerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const person = typeof q.person === 'string' && PERSON_ID.test(q.person) ? q.person : '';
  const what = t('nav.career');
  const none = (page: 'career' | 'appraisal') => (me.levels[page] ?? 'none') === 'none';
  const theirs = person !== '' && !none('career') && !none('appraisal');
  const read: View | 'refused' | 'failed' =
    none('career') || none('appraisal')
      ? 'refused'
      : await (serverRpc('career_view', person ? { p_person: person } : {}) as Promise<unknown>).then(
          (r) => r as View,
          (e: { kind?: string }) => (e.kind === 'NotFound' || e.kind === 'PermissionDenied' ? 'refused' : 'failed'),
        );
  return (
    <Page page="career" title={what}>
      {typeof read === 'object' ? (
        <CareerView key={read.person.id} view={read} />
      ) : (
        <>
          <PageHeader title={what} />
          {read === 'refused' ? (
            <DataState
              kind="no-access"
              what={what}
              // a named person's view is closed to the reader, not the view itself (V731)
              message={t('state.noAccess', { what: theirs ? t('pages.career.thisPersons') : what })}
              back={theirs ? { href: '/kpis/career', label: t('pages.career.backToMine') } : undefined}
            />
          ) : (
            <DataState kind="failed" what={what} message={t('state.failed', { what })} />
          )}
        </>
      )}
    </Page>
  );
}
