import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// The Overview (Landing 78, V710): everyone's page, made of blocks each person arranges. A member sees their own data;
// the Team view needs the capability below. Levels: TECH-SPEC §8.
export default defineModule({
  key: 'overview',
  pages: [
    {
      key: 'overview',
      route: '/overview',
      label: 'nav.overview',
      icon: 'layout-dashboard',
      built: true,
      nav: { group: 'main', order: 15, tier: 'work', barSkip: true },
      defaults: { admin: 'full', head: 'full', manager: 'view', member: 'own', viewer: 'view' },
    },
  ],
  capabilities: [
    // The Team view: the department's work, not only one's own.
    {
      key: 'overview.team',
      page: 'overview',
      label: 'cap.overview.team',
      defaults: { head: true, manager: true, viewer: true },
    },
  ],
  entities: [
    // An arrangement of blocks: a person's, a role's or everyone's. No page: only its author or an admin undoes one.
    {
      key: 'overview_block',
      table: 'overview.block',
      page: null,
      label: 'nav.overview',
      owners: 'person_id',
    },
  ],
  settings: [
    // The one first year (V744): the earliest a plan may be opened for, an achievement or past work dated in, and a year
    // button offers. The latest is always next year, or a later plan's.
    {
      key: 'overview.first_year',
      group: 'settings.performance',
      label: 'setting.overview.first_year',
      schema: z.number().int().min(2015).max(2100),
      default: 2024,
    },
  ],
});
