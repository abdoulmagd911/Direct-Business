import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// Pipeline — tenders, partnership opportunities (V80) and deals, on boards changed by clicks (V700). Levels: §8.
export default defineModule({
  key: 'pipeline',
  pages: [
    {
      key: 'pipeline',
      route: '/pipeline',
      label: 'nav.pipeline',
      icon: 'git-branch',
      nav: { group: 'main', order: 40, tier: 'work', barSkip: true },
      built: true,
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
  ],
  capabilities: [
    // Giving a card to someone else (§3.7a), like tasks.assign.
    { key: 'pipeline.assign', page: 'pipeline', label: 'cap.pipeline.assign', defaults: { head: true, manager: true } },
  ],
  settings: [
    {
      // V703: what Own on the Pipeline shows — the cards a person is on, or all of their department's.
      key: 'pipeline.member_sees',
      group: 'settings.work',
      label: 'setting.pipeline.member_sees',
      schema: z.enum(['own', 'department']),
      default: 'own',
    },
    {
      // The board's "Large deals" view: a card worth this much or more.
      key: 'pipeline.large_deal_sar',
      group: 'settings.work',
      label: 'setting.pipeline.large_deal_sar',
      schema: z.number().min(0).max(1_000_000_000),
      default: 400_000,
    },
  ],
  entities: [
    // The boards themselves and their card fields (V700, V702), edited on the Pipeline.
    { key: 'pipeline_board', table: 'pipeline.board', page: 'settings.work', label: 'entity.pipeline_board' },
    { key: 'pipeline_field', table: 'pipeline.field', page: 'settings.work', label: 'entity.pipeline_field' },
    // The boards' lists (V99, V457, V476): stages on locked meanings, the Source every card needs, the lost reasons.
    {
      key: 'pipeline_stage',
      table: 'pipeline.stage',
      page: 'settings.work',
      label: 'entity.pipeline_stage',
      list: true,
    },
    {
      key: 'pipeline_source',
      table: 'pipeline.source',
      page: 'settings.work',
      label: 'entity.pipeline_source',
      list: true,
    },
    {
      key: 'pipeline_lost_reason',
      table: 'pipeline.lost_reason',
      page: 'settings.work',
      label: 'entity.pipeline_lost_reason',
      list: true,
    },
    // A card: seen by the people on it, or its whole department by the setting above (V96, V703); changed by its owner or maker with Own, or with Full.
    {
      key: 'tender',
      table: 'pipeline.tender',
      page: 'pipeline',
      label: 'entity.tender',
      owners: 'pipeline.tender_owners',
      level: 'pipeline.row_level',
    },
    {
      key: 'opportunity',
      table: 'pipeline.opportunity',
      page: 'pipeline',
      label: 'entity.opportunity',
      owners: 'pipeline.opportunity_owners',
      level: 'pipeline.row_level',
    },
    {
      key: 'deal',
      table: 'pipeline.deal',
      page: 'pipeline',
      label: 'entity.deal',
      owners: 'pipeline.deal_owners',
      level: 'pipeline.row_level',
    },
    {
      key: 'pipeline_card_task',
      table: 'pipeline.card_task',
      page: 'pipeline',
      label: 'entity.pipeline_card_task',
      owners: 'pipeline.card_task_owners',
      level: 'pipeline.row_level',
    },
    {
      key: 'pipeline_stage_change',
      table: 'pipeline.stage_change',
      page: 'pipeline',
      label: 'entity.pipeline_stage_change',
      owners: 'pipeline.stage_change_owners',
      level: 'pipeline.row_level',
      // What happened stays as it was logged: retiring a stage leaves its history alone (V161).
      history: true,
    },
  ],
});
