import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { loadProject, projectId } from '@/modules/projects/load';
import { ProjectScreen } from '@/modules/projects/screens/ProjectScreen';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.projects');

/** One project's page (boards 35 and 37), at its number or its id. */
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id: key }, t, me, locale] = await Promise.all([params, getTranslations(), requireMe(), getLocale()]);
  const title = t('nav.projects');
  if ((me.levels.projects ?? 'none') === 'none')
    return (
      <Page page="projects" title={title}>
        {null}
      </Page>
    );
  const id = await projectId(decodeURIComponent(key));
  const data = id ? await loadProject(id, locale) : null;
  if (!data) notFound();
  return (
    <Page page="projects" title={title}>
      <ProjectScreen data={data} today={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })} />
    </Page>
  );
}
