import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

/** The blocks a Career view can hold (Landing 75, V673). */
export const CAREER_BLOCKS = ['cycles', 'company_kpis', 'strengths'] as const;

// The Career view — one person's appraisal cycles side by side, read only (V673). It sits under Achievements. A level of
// Own opens one's own and one's direct reports'; an admin opens anyone's; nobody else's can be opened at any level (V96).
export default defineModule({
  key: 'career',
  pages: [
    {
      key: 'career',
      route: '/kpis/career',
      label: 'nav.career',
      icon: 'star',
      built: true,
      nav: { group: 'main', order: 81, tier: 'manage', tabOf: 'kpis' },
      levels: ['none', 'own'],
      defaults: { admin: 'own', head: 'own', manager: 'own', member: 'own' },
    },
  ],
  settings: [
    // What the view shows, in order: changed by clicks in Settings → Targets, for all of Direct or one department.
    {
      key: 'career.view',
      group: 'settings.performance',
      label: 'setting.career.view',
      schema: z
        .array(
          z.object({
            type: z.enum(CAREER_BLOCKS),
            title_en: z.string().min(1).max(60),
            title_ar: z.string().min(1).max(60),
            rows: z.number().int().min(1).max(20),
            shown: z.boolean(),
          }),
        )
        .max(12),
      default: [
        { type: 'cycles', title_en: 'Cycles', title_ar: 'الدورات', rows: 5, shown: true },
        { type: 'company_kpis', title_en: 'Corporate KPIs', title_ar: 'مؤشرات الشركة', rows: 10, shown: true },
        { type: 'strengths', title_en: 'Strength points', title_ar: 'نقاط القوة', rows: 4, shown: true },
      ],
    },
    // An item of the appraisal is a strength from this score on.
    {
      key: 'career.strength_from_pct',
      group: 'settings.performance',
      label: 'setting.career.strength_from_pct',
      schema: z.number().min(1).max(1000),
      default: 80,
    },
  ],
});
