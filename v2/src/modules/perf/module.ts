import { MONTHS } from '@/core/settings/rules';
import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// KPIs, with achievements and challenges; and the Plan & performance settings. Levels: TECH-SPEC §8.
export default defineModule({
  key: 'perf',
  pages: [
    {
      key: 'kpis',
      route: '/kpis',
      label: 'nav.kpis',
      icon: 'target',
      built: true,
      nav: { group: 'main', order: 80, tier: 'manage', viewer: true },
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      key: 'settings.performance',
      route: '/settings/performance',
      label: 'nav.settings.performance',
      nav: { group: 'settings', order: 40 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
  ],
  entities: [
    // A department's plan for a year and its achievement categories: edited by admins in Settings → Targets (§3.8).
    // Their labels reuse words both catalogs hold until builder C's Arabic for their own arrives (V376).
    { key: 'plan', table: 'perf.plan', page: 'settings.performance', label: 'nav.settings.performance' },
    // A plan's target for one category in one month (FIX-23): the targets screen's rows, read and written there.
    { key: 'target', table: 'perf.target', page: 'settings.performance', label: 'nav.settings.performance' },
    // Who is Responsible for a plan's category KPI (Landing 54): read on Reports → KPI pace, set with Full on KPIs.
    { key: 'kpi_responsible', table: 'perf.kpi_responsible', page: 'kpis', label: 'pages.kpiPace.responsible' },
    // The result typed for a KPI and a month (Landing 62f): seen and changed with the KPIs, in a department one sees.
    {
      key: 'kpi_reading',
      table: 'perf.kpi_reading',
      page: 'kpis',
      label: 'pages.kpiPace.result.entity',
      level: 'perf.kpi_reading_level',
    },
    {
      key: 'achievement_category',
      table: 'perf.achievement_category',
      page: 'settings.performance',
      label: 'nav.settings.performance',
    },
    // An achievement and what hangs on it: seen by the whole team of its department (V96), changed by its own people
    // with Own on KPIs, or anyone's with Full (§3.8); its owner, creator and participants are told of changes.
    {
      key: 'achievement',
      table: 'perf.achievement',
      page: 'kpis',
      label: 'entity.achievement',
      owners: 'perf.achievement_owners',
      level: 'perf.row_level',
    },
    {
      key: 'achievement_ref',
      table: 'perf.achievement_ref',
      page: 'kpis',
      label: 'entity.achievement',
      owners: 'perf.achievement_ref_owners',
      level: 'perf.row_level',
    },
    {
      key: 'achievement_participant',
      table: 'perf.achievement_participant',
      page: 'kpis',
      label: 'entity.achievement',
      owners: 'perf.achievement_participant_owners',
      level: 'perf.row_level',
    },
    // An invoice an achievement stands on (Landing 92, V593): Finance's to show, so no `owners`, who would see it
    // whatever their pages.
    {
      key: 'achievement_invoice',
      table: 'perf.achievement_invoice',
      page: 'kpis',
      label: 'entity.achievement_invoice',
      level: 'perf.achievement_invoice_level',
    },
    // How much an achievement mattered (V592): a list kept in Settings → Targets.
    {
      key: 'impact_level',
      table: 'perf.impact_level',
      page: 'settings.performance',
      label: 'entity.impact_level',
      list: true,
    },
  ],
  // Landing 62e (V670): the two figures KPI pace and the Responsible rule used to carry in the code. An admin changes
  // them in Settings → Targets.
  settings: [
    {
      key: 'perf.pace_bands',
      group: 'settings.performance',
      label: 'setting.perf.pace_bands',
      schema: z.object({ on_track: z.number().int().min(1).max(200), at_risk: z.number().int().min(0).max(200) }),
      default: { on_track: 90, at_risk: 70 },
    },
    {
      key: 'perf.kpi_responsible_max',
      group: 'settings.performance',
      label: 'setting.perf.kpi_responsible_max',
      schema: z.number().int().min(1).max(50),
      default: 3,
    },
    // Landing 84 (V743, V745). The month counts for the years that begin after it is set: perf.appraisal_start_of.
    {
      key: 'perf.appraisal_year_start',
      group: 'settings.performance',
      label: 'setting.perf.appraisal_year_start',
      schema: z.enum(MONTHS),
      default: 'april',
      effectiveDated: true,
    },
    {
      key: 'perf.repeat_rule',
      group: 'settings.performance',
      label: 'setting.perf.repeat_rule',
      schema: z.object({ months: z.number().int().min(1).max(60), likeness: z.number().int().min(30).max(100) }),
      default: { months: 12, likeness: 60 },
    },
    {
      key: 'perf.years_back',
      group: 'settings.performance',
      label: 'setting.perf.years_back',
      schema: z.object({ kpis: z.number().int().min(0).max(10), appraisal: z.number().int().min(0).max(10) }),
      default: { kpis: 2, appraisal: 2 },
    },
  ],
});
