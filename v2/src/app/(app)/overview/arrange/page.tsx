import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { requireMe } from '@/core/auth/require-me';
import { readLayout } from '@/modules/overview/read';
import { Arrange } from '@/modules/overview/screens/Arrange';
import { askedOf } from '@/modules/overview/types';
import { riyadhDay } from '@/modules/tasks/rules';
import { buttonVariants } from '@/ui/button-variants';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('pages.overview.arrangeBlocks');

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Arrange blocks (Landing 78): one view of one scope — oneself unless an admin names a role or everyone. */
export default async function ArrangePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const open = (me.levels.overview ?? 'none') !== 'none';
  const { view } = askedOf(q, me.capabilities.includes('overview.team'), riyadhDay(new Date()));
  const role = q.scope === 'role' && typeof q.role === 'string' && UUID.test(q.role) ? q.role : undefined;
  const scope = role ? 'role' : q.scope === 'everyone' ? 'everyone' : 'person';
  const layout = open ? await readLayout(view, scope, role).catch(() => null) : null;
  const title = t('pages.overview.arrangeBlocks');
  return (
    <Page page="overview" title={t('nav.overview')}>
      {layout ? (
        // a saved or reset arrangement, another view or another scope starts the screen again from what is stored
        <Arrange key={JSON.stringify([layout.view, layout.scope, layout.role_id, layout.blocks])} layout={layout} />
      ) : (
        <>
          <PageHeader title={title} />
          <DataState
            kind="failed"
            message={t('state.failed', { what: title })}
            action={
              <Link href="/overview" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
                {t('common.back')}
              </Link>
            }
          />
        </>
      )}
    </Page>
  );
}
