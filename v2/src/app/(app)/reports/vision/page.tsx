import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { VisionBoard } from '@/modules/vision/screens/VisionBoard';
import type { VisionBoard as Board } from '@/modules/vision/types';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.vision');

/** Reports → Vision board (Landing 74, V672): one read of api.vision_board; the database decides what this reader gets. */
export default async function VisionPage() {
  const [me, t] = await Promise.all([requireMe(), getTranslations()]);
  const what = t('nav.vision');
  const board =
    (me.levels.vision ?? 'none') === 'none'
      ? null
      : ((await (serverRpc('vision_board', {} as never) as Promise<unknown>).catch(() => null)) as Board | null);
  return (
    <Page page="vision" title={what}>
      {board ? (
        <VisionBoard board={board} />
      ) : (
        <>
          <PageHeader title={what} />
          <DataState kind="failed" what={what} message={t('state.failed', { what })} />
        </>
      )}
    </Page>
  );
}
