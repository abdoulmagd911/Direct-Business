import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { getAppSettings } from '@/core/settings/app';
import { readBlocks, readLayout } from '@/modules/overview/read';
import { Overview } from '@/modules/overview/screens/Overview';
import { askedOf, hrefOf } from '@/modules/overview/types';
import { riyadhDay } from '@/modules/tasks/rules';
import { buttonVariants } from '@/ui/button-variants';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';
import Link from 'next/link';

export const generateMetadata = pageTitle('nav.overview');

/**
 * The Overview (Landing 78, V710): the arrangement first — it says which blocks are this person's — then every shown
 * block's own read at once. The Team view opens with the capability `overview.team`; everyone else has Me.
 */
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t, app] = await Promise.all([searchParams, requireMe(), getTranslations(), getAppSettings()]);
  const title = t('nav.overview');
  if ((me.levels.overview ?? 'none') === 'none')
    return (
      <Page page="overview" title={title}>
        {null}
      </Page>
    );
  const today = riyadhDay(new Date());
  const asked = askedOf(q, me.capabilities.includes('overview.team'), today, app.rules?.appraisal_start);
  const layout = await readLayout(asked.view).catch(() => null);
  if (!layout)
    return (
      <Page page="overview" title={title}>
        <PageHeader title={title} />
        <DataState
          kind="failed"
          message={t('state.failed', { what: title })}
          action={
            <Link href={hrefOf(asked)} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              {t('common.tryAgain')}
            </Link>
          }
        />
      </Page>
    );
  const blocks = await readBlocks(layout.blocks, asked, today);
  return (
    <Page page="overview" title={title}>
      <Overview
        layout={layout}
        blocks={blocks}
        asked={asked}
        today={today}
        levels={me.levels}
        start={app.rules?.appraisal_start}
      />
    </Page>
  );
}
