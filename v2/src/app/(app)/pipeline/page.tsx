import { getLocale, getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { readFilters } from '@/modules/pipeline/board';
import { loadPipeline } from '@/modules/pipeline/load';
import { PipelineScreen } from '@/modules/pipeline/screens/PipelineScreen';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.pipeline');

type Params = Record<string, string | string[] | undefined>;

/** The Pipeline (§3.7a; boards 27 to 33): one board, its funnel and its cards. The board and its filters are in the address. */
export default async function PipelinePage({ searchParams }: { searchParams: Promise<Params> }) {
  const [t, me, locale, params] = await Promise.all([getTranslations(), requireMe(), getLocale(), searchParams]);
  const title = t('nav.pipeline');
  if ((me.levels.pipeline ?? 'none') === 'none')
    return (
      <Page page="pipeline" title={title}>
        {null}
      </Page>
    );
  const word = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);
  const data = await loadPipeline(word(params.board), word(params.card), locale);
  return (
    <Page page="pipeline" title={title}>
      <PipelineScreen
        key={data.screen.board.key}
        data={data}
        filters={readFilters(params)}
        card={word(params.card)}
        today={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })}
      />
    </Page>
  );
}
