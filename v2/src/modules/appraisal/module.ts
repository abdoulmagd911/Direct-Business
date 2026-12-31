import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// Appraisal — always also yourself and your reporting line (row rules, P5-8). Levels: TECH-SPEC §8.
export default defineModule({
  key: 'appraisal',
  pages: [
    {
      key: 'appraisal',
      route: '/appraisal',
      label: 'nav.appraisal',
      icon: 'clipboard-check',
      nav: { group: 'main', order: 100, tier: 'manage', tabOf: 'kpis' },
      defaults: { admin: 'full', head: 'own', manager: 'own', member: 'own' },
      // Landing 62c: the evidence view and the scoring screens are real, so the page shows in the menu (QA3-002)
      built: true,
    },
  ],
  entities: [
    // The appraisal's scales, template, cycles, and each person's appraisal and scores (Landing 62b, V667).
    {
      // the person, who evaluates them, and admins — in the log and the history too (V96, V754)
      key: 'appraisal',
      table: 'appraisal.appraisal',
      page: 'appraisal',
      label: 'nav.appraisal',
      private: true,
      visible: 'appraisal.appraisal_visible',
    },
    { key: 'appraisal_cycle', table: 'appraisal.cycle', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_cycle_node', table: 'appraisal.cycle_node', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_cycle_step', table: 'appraisal.cycle_step', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_template', table: 'appraisal.template', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_template_node', table: 'appraisal.template_node', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_grade_band', table: 'appraisal.grade_band', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_points_table', table: 'appraisal.points_table', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_points_band', table: 'appraisal.points_band', page: 'appraisal', label: 'nav.appraisal' },
    {
      key: 'appraisal_corporate_actual',
      table: 'appraisal.corporate_actual',
      page: 'appraisal',
      label: 'nav.appraisal',
    },
    {
      key: 'appraisal_item_param',
      table: 'appraisal.item_param',
      page: 'appraisal',
      label: 'nav.appraisal',
      private: true,
      visible: 'appraisal.item_param_visible',
    },
    {
      key: 'appraisal_score',
      table: 'appraisal.score',
      page: 'appraisal',
      label: 'nav.appraisal',
      private: true,
      visible: 'appraisal.score_visible',
    },
  ],
  // The appraisal's starting values (Landing 62d, V669): what a NEW cycle, item or template begins with. An admin
  // changes them in Settings → Targets; nothing already opened moves. Made-up starting figures from the owner's own
  // order (V3 the sections 70 / 25 / 5, V42 the cap 120 %, the tool's grade bands) — never a real template.
  settings: [
    {
      key: 'appraisal.pass_mark',
      group: 'settings.performance',
      label: 'setting.appraisal.pass_mark',
      schema: z.number().min(0).max(100),
      default: 70,
    },
    {
      key: 'appraisal.item_cap_pct',
      group: 'settings.performance',
      label: 'setting.appraisal.item_cap_pct',
      schema: z.number().min(100).max(1000),
      default: 120,
    },
    {
      key: 'appraisal.section_weights',
      group: 'settings.performance',
      label: 'setting.appraisal.section_weights',
      schema: z
        .array(
          z.object({
            code: z
              .string()
              .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
              .max(40),
            title_en: z.string().min(1).max(120),
            title_ar: z.string().min(1).max(120),
            weight: z.number().min(0).max(100),
          }),
        )
        .max(12),
      default: [
        { code: 'KPI', title_en: 'KPIs', title_ar: 'مؤشرات الأداء', weight: 70 },
        { code: 'COMP', title_en: 'Competencies', title_ar: 'الكفاءات', weight: 25 },
        { code: 'VAL', title_en: 'Values', title_ar: 'القيم', weight: 5 },
      ],
    },
    {
      key: 'appraisal.grade_bands_start',
      group: 'settings.performance',
      label: 'setting.appraisal.grade_bands_start',
      schema: z
        .array(
          z.object({
            label: z.string().min(1).max(40),
            from_pct: z.number().min(0).max(1000),
            to_pct: z.number().min(0).max(1000),
          }),
        )
        .min(1)
        .max(20),
      default: [
        { label: 'Fail', from_pct: 0, to_pct: 64.99 },
        { label: 'D', from_pct: 65, to_pct: 69.99 },
        { label: 'C', from_pct: 70, to_pct: 74.99 },
        { label: 'C+', from_pct: 75, to_pct: 79.99 },
        { label: 'B', from_pct: 80, to_pct: 84.99 },
        { label: 'B+', from_pct: 85, to_pct: 89.99 },
        { label: 'A', from_pct: 90, to_pct: 94.99 },
        { label: 'A+', from_pct: 95, to_pct: 100 },
      ],
    },
  ],
});
