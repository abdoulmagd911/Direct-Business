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
      nav: { group: 'main', order: 100, tier: 'manage' },
      defaults: { admin: 'full', head: 'own', manager: 'own', member: 'own' },
      // Landing 62c: the evidence view and the scoring screens are real, so the page shows in the menu (QA3-002)
      built: true,
    },
  ],
  entities: [
    // The appraisal's scales, template, cycles, and each person's appraisal and scores (Landing 62b, V667).
    { key: 'appraisal', table: 'appraisal.appraisal', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_cycle', table: 'appraisal.cycle', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_cycle_node', table: 'appraisal.cycle_node', page: 'appraisal', label: 'nav.appraisal' },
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
    { key: 'appraisal_item_param', table: 'appraisal.item_param', page: 'appraisal', label: 'nav.appraisal' },
    { key: 'appraisal_score', table: 'appraisal.score', page: 'appraisal', label: 'nav.appraisal' },
  ],
});
