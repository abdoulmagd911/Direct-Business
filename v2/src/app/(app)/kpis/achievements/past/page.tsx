import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import type { OrgAnswer } from '@/modules/org/types';
import { PastAchievements } from '@/modules/perf/screens/PastAchievements';
import type { Category } from '@/modules/perf/types';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('pages.achievements.past.title');

/** Past achievements pasted from a report (Landing 95, V780), for everyone who may log one: Own or Full on KPIs. */
export default async function PastAchievementsPage() {
  const [me, t] = await Promise.all([requireMe(), getTranslations()]);
  const level = me.levels.kpis ?? 'none';
  const title = t('pages.achievements.past.title');
  if (level !== 'own' && level !== 'full') {
    return (
      <Page page="kpis" title={title}>
        <PageHeader title={title} />
        <DataState
          kind="no-access"
          what={title}
          message={t('state.noAccess', { what: title })}
          back={{ href: '/kpis/achievements', label: t('pages.achievements.backTo') }}
        />
      </Page>
    );
  }
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric' }).format(new Date()),
  );
  // null = the read did not answer: the screen says so and offers to read again, never "no plan"
  const [categories, org] = await Promise.all([
    (serverRpc('achievement_categories', { p_year: year }) as Promise<unknown>).catch(() => null),
    (serverRpc('org', {} as never) as Promise<unknown>).catch(() => null),
  ]);
  return (
    <Page page="kpis" title={title}>
      <PastAchievements categories={categories as Category[] | null} year={year} org={org as OrgAnswer | null} />
    </Page>
  );
}
