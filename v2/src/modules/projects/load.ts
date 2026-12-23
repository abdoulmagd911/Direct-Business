import 'server-only';
import { serverRpc } from '@/core/db/server-rpc';
import { readOrFail } from '@/modules/org/read-or-fail';
import type { OrgAnswer } from '@/modules/org/types';
import type { TaskStatus } from '@/modules/tasks/types';
import type { FileKindOption, RecordFile } from '@/ui/record/FilesSection';
import type { ProjectDetail, ProjectsAnswer } from './types';

export type ProjectsData = { answer: ProjectsAnswer; org: OrgAnswer | null; failed: string[] };

/** Every project this person may see (V708), how the list is set up, and who is who. */
export async function loadProjects(): Promise<ProjectsData> {
  const failed: string[] = [];
  const [answer, org] = await Promise.all([
    serverRpc('projects_screen', {} as never) as unknown as Promise<ProjectsAnswer>,
    readOrFail<OrgAnswer>('org', failed, () => serverRpc('org', {} as never)),
  ]);
  return { answer, org, failed };
}

export type ProjectData = {
  project: ProjectDetail;
  org: OrgAnswer | null;
  files: RecordFile[] | null;
  kinds: FileKindOption[];
  statuses: TaskStatus[];
  failed: string[];
};

/** The kinds of file that go on a project: what names a person, an invoice or an old report does not. */
const NOT_ON_A_PROJECT = [
  'invoice',
  'certificate',
  'legacy_report',
  'logo',
  'avatar',
  'travel_policy',
  'tender_document',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER = /^PRJ-\d{4}-\d{3,}$/;

/** A project's address is its number, or its id (what a notice or a search hit carries). */
export async function projectId(key: string): Promise<string | null> {
  if (UUID.test(key)) return key;
  if (!NUMBER.test(key)) return null;
  const r = (await serverRpc('projects', { p_filter: { q: key }, p_limit: 20 })) as unknown as {
    rows: { id: string; number: string }[];
  };
  return r.rows.find((x) => x.number === key)?.id ?? null;
}

/** One project's page; null when it is not there for this person. */
export async function loadProject(id: string, locale: string): Promise<ProjectData | null> {
  const failed: string[] = [];
  type Kind = { key: string; name_en: string; name_ar: string | null; active: boolean };
  const [project, org, files, kinds, statuses] = await Promise.all([
    serverRpc('project', { p_id: id }).then(
      (r) => r as unknown as ProjectDetail,
      (e: { kind?: string }) => {
        if (e.kind === 'NotFound' || e.kind === 'PermissionDenied') return null;
        throw e;
      },
    ),
    readOrFail<OrgAnswer>('org', failed, () => serverRpc('org', {} as never)),
    readOrFail<RecordFile[]>('files', failed, () => serverRpc('files', { p_entity: 'project', p_id: id })),
    readOrFail<Kind[]>('file_kinds', failed, () => serverRpc('list', { p_list: 'file_kind' })),
    readOrFail<TaskStatus[]>('statuses', failed, () => serverRpc('list', { p_list: 'task_status' })),
  ]);
  if (!project) return null;
  const on = (kinds ?? []).filter((k) => k.active && !NOT_ON_A_PROJECT.includes(k.key));
  return {
    project,
    org,
    files,
    // "Other" keeps the file's own name, so it is the one offered first
    kinds: [...on.filter((k) => k.key === 'other'), ...on.filter((k) => k.key !== 'other')].map((k) => ({
      kind: k.key,
      purpose: 'attachment',
      label: locale === 'ar' && k.name_ar ? k.name_ar : k.name_en,
    })),
    statuses: statuses ?? [],
    failed,
  };
}
