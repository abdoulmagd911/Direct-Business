import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { loadProjects } from '@/modules/projects/load';
import { readFilters } from '@/modules/projects/project';
import { ProjectsScreen } from '@/modules/projects/screens/ProjectsScreen';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.projects');

type Params = Record<string, string | string[] | undefined>;

/** Projects (boards 34 to 39): the projects this person may see. The view, the filters and the order are in the address. */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [t, me, params] = await Promise.all([getTranslations(), requireMe(), searchParams]);
  const title = t('nav.projects');
  if ((me.levels.projects ?? 'none') === 'none')
    return (
      <Page page="projects" title={title}>
        {null}
      </Page>
    );
  const data = await loadProjects();
  return (
    <Page page="projects" title={title}>
      <ProjectsScreen
        data={data}
        filters={readFilters(params)}
        adding={params.new === '1'}
        today={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })}
      />
    </Page>
  );
}
