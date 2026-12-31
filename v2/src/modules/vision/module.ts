import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

/**
 * What a row of the board can be (Landing 74, V672). A `column_…` row starts a column — its subject gives the column its
 * small line, its status and its link — and every row after it, up to the next column row, is a block of that column.
 */
export const BOARD_ROWS = [
  'column_appraisal',
  'column_work',
  'column_department',
  'column_plain',
  'personal_kpis',
  'evidence',
  'my_tasks',
  'latest_achievements',
  'kpi_pace',
  'department_year',
] as const;

// The Vision board — a read-only page over what is already recorded (V526, V527, V672). It sits under Reports; a person
// who cannot open Reports has it in the menu instead (`tabOf`). Who sees it is a level like any page's: none or view.
export default defineModule({
  key: 'vision',
  pages: [
    {
      key: 'vision',
      route: '/reports/vision',
      label: 'nav.vision',
      icon: 'eye',
      built: true,
      nav: { group: 'main', order: 91, tier: 'work', tabOf: 'reports' },
      levels: ['none', 'view'],
      defaults: { admin: 'view', head: 'view', manager: 'view', member: 'view', viewer: 'view' },
    },
  ],
  settings: [
    // The whole board as one list: its columns and blocks, their names in both languages, their order, how many rows a
    // list holds and whether each shows. An admin changes it by clicks in Settings → Targets, for all of Direct or for
    // one department.
    {
      key: 'vision.board',
      group: 'settings.performance',
      label: 'setting.vision.board',
      schema: z
        .array(
          z.object({
            type: z.enum(BOARD_ROWS),
            title_en: z.string().min(1).max(60),
            title_ar: z.string().min(1).max(60),
            rows: z.number().int().min(1).max(20),
            shown: z.boolean(),
          }),
        )
        .max(40),
      default: [
        { type: 'column_appraisal', title_en: 'Personal', title_ar: 'شخصي', rows: 5, shown: true },
        { type: 'personal_kpis', title_en: 'Personal KPIs', title_ar: 'المؤشرات الشخصية', rows: 5, shown: true },
        { type: 'evidence', title_en: 'Evidence', title_ar: 'الإثبات', rows: 5, shown: true },
        { type: 'column_work', title_en: 'My work', title_ar: 'عملي', rows: 5, shown: true },
        { type: 'my_tasks', title_en: 'Tasks', title_ar: 'المهام', rows: 5, shown: true },
        {
          type: 'latest_achievements',
          title_en: 'Latest achievements',
          title_ar: 'أحدث الإنجازات', // check-allow: one-copy — a label's words, not a folding table
          rows: 3,
          shown: true,
        },
        { type: 'column_department', title_en: 'Department', title_ar: 'الإدارة', rows: 5, shown: true },
        { type: 'kpi_pace', title_en: 'KPI pace', title_ar: 'وتيرة مؤشرات الأداء', rows: 5, shown: true },
        { type: 'department_year', title_en: 'This year', title_ar: 'هذا العام', rows: 5, shown: true },
      ],
    },
  ],
});
