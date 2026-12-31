import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// Projects. Levels: TECH-SPEC §8.
export default defineModule({
  key: 'projects',
  pages: [
    {
      key: 'projects',
      route: '/projects',
      label: 'nav.projects',
      icon: 'folder-kanban',
      nav: { group: 'main', order: 60, tier: 'manage', barSkip: true, tabOf: 'tasks' },
      built: true,
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
  ],
  // Seen by the people on it, or its whole department by the setting below (V96, V708); changed by its owner or maker
  // with Own, or anyone with Full (§5).
  entities: [
    // How the list and a project's page are laid out (V706), edited on Projects.
    { key: 'project_column', table: 'work.project_column', page: 'settings.work', label: 'entity.project_column' },
    { key: 'project_section', table: 'work.project_section', page: 'settings.work', label: 'entity.project_section' },
    {
      key: 'project_member',
      table: 'work.project_member',
      page: 'projects',
      label: 'entity.project_member',
      owners: 'work.project_member_owners',
      level: 'work.row_level',
    },
    {
      key: 'project',
      table: 'work.project',
      page: 'projects',
      label: 'entity.project',
      owners: 'owner_id',
      level: 'work.row_level',
    },
    {
      key: 'project_health',
      table: 'work.project_health',
      page: 'projects',
      label: 'entity.project_health',
      owners: 'work.project_health_owners',
      level: 'work.row_level',
      history: true,
    },
  ],
  settings: [
    {
      // V708: what Own on Projects shows — the projects a person is on, or all of their department's.
      key: 'projects.member_sees',
      group: 'settings.work',
      label: 'setting.projects.member_sees',
      schema: z.enum(['own', 'department']),
      default: 'own',
    },
    {
      // V401: a live project with no health update for this many days tells its owner once (the daily job).
      key: 'work.project_update_days',
      group: 'settings.work',
      label: 'setting.work.project_update_days',
      schema: z.number().int().min(1).max(90),
      default: 14,
      effectiveDated: true,
    },
  ],
});
