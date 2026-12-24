import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';
import { START_RULES } from '../../core/settings/rules';
import { WEEK_DAYS } from '../../core/settings/week';

// Tasks, and the Work settings (§3.2). Levels: TECH-SPEC §8.
export default defineModule({
  key: 'tasks',
  pages: [
    {
      key: 'tasks',
      route: '/tasks',
      label: 'nav.tasks',
      icon: 'check-square',
      built: true,
      nav: { group: 'main', order: 20, tier: 'work' },
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      key: 'settings.work',
      route: '/settings/work',
      label: 'nav.settings.work',
      nav: { group: 'settings', order: 60 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
  ],
  capabilities: [
    { key: 'tasks.assign', page: 'tasks', label: 'cap.tasks.assign', defaults: { head: true, manager: true } },
    // P1b (FIX-05 F024, FIX-01 F100/F138 — own tasks only): a Member may give away a task they own or created,
    // and a task they create. It unlocks nothing else: the Team view, backfilling for others and the load figures
    // stay gated on `tasks.assign`, and the doors check the ownership (work.tasks_assign, api.task_create).
    {
      key: 'tasks.assign_own',
      page: 'tasks',
      label: 'cap.tasks.assign_own',
      defaults: { head: true, manager: true, member: true },
    },
  ],
  entities: [
    { key: 'priority', table: 'work.priority', page: 'settings.work', label: 'entity.priority', list: true },
    // Direct's systems a reference points into, with each one's URL pattern (V98, V99, V154).
    { key: 'ref_system', table: 'work.ref_system', page: 'settings.work', label: 'entity.ref_system', list: true },
    // Statuses on four locked meanings (V401), the task's category (V438), the projects' statuses.
    { key: 'task_status', table: 'work.task_status', page: 'settings.work', label: 'entity.task_status', list: true },
    { key: 'task_type', table: 'work.task_type', page: 'settings.work', label: 'entity.task_type', list: true },
    // What one person may ask another for on a record (V761): a decision is answered Yes or No.
    { key: 'ask_kind', table: 'work.ask_kind', page: 'settings.work', label: 'entity.ask_kind', list: true },
    {
      key: 'project_status',
      table: 'work.project_status',
      page: 'settings.work',
      label: 'entity.project_status',
      list: true,
    },
    // A task and what hangs on it: seen by the whole team of its department (V96), changed by its owner or creator with
    // Own, or anyone with Full (§5); its helpers are told of changes.
    {
      key: 'task',
      table: 'work.task',
      page: 'tasks',
      label: 'entity.task',
      owners: 'work.task_owners',
      level: 'work.row_level',
    },
    {
      key: 'task_helper',
      table: 'work.task_helper',
      page: 'tasks',
      label: 'entity.task_helper',
      owners: 'work.task_helper_owners',
      level: 'work.row_level',
    },
    {
      key: 'action_item',
      table: 'work.action_item',
      page: 'tasks',
      label: 'entity.action_item',
      owners: 'work.action_item_owners',
      level: 'work.row_level',
    },
    {
      key: 'action_item_helper',
      table: 'work.action_item_helper',
      page: 'tasks',
      label: 'entity.action_item_helper',
      owners: 'work.action_item_helper_owners',
      level: 'work.row_level',
    },
    {
      key: 'task_ref',
      table: 'work.task_ref',
      page: 'tasks',
      label: 'entity.task_ref',
      owners: 'work.task_ref_owners',
      level: 'work.row_level',
    },
    {
      key: 'task_contact',
      table: 'work.task_contact',
      page: 'tasks',
      label: 'entity.task_contact',
      owners: 'work.task_contact_owners',
      level: 'work.row_level',
    },
    // A comment on a task (V657): read by whoever sees the task, written by whoever may change it or helps on it; its one
    // owner is its author.
    {
      key: 'task_comment',
      table: 'work.task_comment',
      page: 'tasks',
      label: 'entity.task_comment',
      owners: 'work.task_comment_owners',
      level: 'work.row_level',
    },
    {
      key: 'task_status_change',
      table: 'work.task_status_change',
      page: 'tasks',
      label: 'entity.task_status_change',
      owners: 'work.task_status_change_owners',
      level: 'work.row_level',
      // What happened stays as it was logged: retiring a status leaves its history alone (V161).
      history: true,
    },
    // Templates, generated on a schedule or offered by an event (§3.7, V479), and the occurrences made: admins' own, on
    // Settings › Work; a person reads an offered template only through its door (api.templates_offered).
    { key: 'task_template', table: 'work.task_template', page: 'settings.work', label: 'entity.task_template' },
    { key: 'task_occurrence', table: 'work.task_occurrence', page: 'settings.work', label: 'entity.task_occurrence' },
  ],
  settings: [
    {
      // V400: an entry logged more than this many days after it happened is "logged late" (after go-live). Effective-dated
      // (PRF-143): an entry is judged by the value in force on the day it was logged.
      key: 'work.late_days',
      group: 'settings.work',
      label: 'setting.work.late_days',
      schema: z.number().int().min(1).max(90),
      default: 14,
      effectiveDated: true,
    },
    {
      key: 'work.no_update_days',
      group: 'settings.work',
      label: 'setting.work.no_update_days',
      schema: z.number().int().min(1).max(60),
      default: 7,
      effectiveDated: true,
    },
    {
      // V762: after this many working days the person who asked sees "No answer yet"
      key: 'work.ask_no_answer_days',
      group: 'settings.work',
      label: 'setting.work.ask_no_answer_days',
      schema: z.number().int().min(1).max(30),
      default: 2,
      effectiveDated: true,
    },
    {
      key: 'work.week_starts_on',
      group: 'settings.work',
      label: 'setting.work.week_starts_on',
      schema: z.enum(['saturday', 'sunday', 'monday']),
      default: 'sunday',
      effectiveDated: true,
    },
    {
      // Landing 83: the days off. At least one day off and one working day stay; the database refuses the rest
      // (core.fixed_numbers_check). Effective-dated: a past month's pace keeps the weekend it had.
      key: 'work.weekend_days',
      group: 'settings.work',
      label: 'setting.work.weekend_days',
      schema: z.array(z.enum(WEEK_DAYS)).min(1).max(6),
      default: ['friday', 'saturday'],
      effectiveDated: true,
    },
    {
      // Landing 83: the day My day marks as review day and the weekly bell rings (at nudge.weekly_time).
      key: 'work.review_day',
      group: 'settings.work',
      label: 'setting.work.review_day',
      schema: z.enum(WEEK_DAYS),
      default: 'thursday',
      effectiveDated: true,
    },
    {
      key: 'work.meeting_note_on_time_days',
      group: 'settings.work',
      label: 'setting.work.meeting_note_on_time_days',
      schema: z.number().int().min(0).max(14),
      default: 1,
      effectiveDated: true,
    },
    {
      key: 'work.reminder_days_before_due',
      group: 'settings.work',
      label: 'setting.work.reminder_days_before_due',
      schema: z.number().int().min(0).max(30),
      default: 1,
      effectiveDated: true,
    },
    {
      key: 'work.pipeline_weekly_target',
      group: 'settings.work',
      label: 'setting.work.pipeline_weekly_target',
      schema: z.number().int().min(0).max(100),
      default: 1,
      effectiveDated: true,
    },
    // Landing 84: values that were fixed in the code. One value for everyone (core.setting_limits_check), and what each
    // starts at stands in src/core/settings/rules.ts, which the screens use too.
    {
      // How many tasks each of the three groups of Today's Three holds.
      key: 'work.todays_three_each',
      group: 'settings.work',
      label: 'setting.work.todays_three_each',
      schema: z.number().int().min(1).max(10),
      default: START_RULES.three_each,
    },
    {
      // How many done tasks make a streak day. Effective-dated: a day already counted keeps the number it had.
      key: 'work.streak_tasks_a_day',
      group: 'settings.work',
      label: 'setting.work.streak_tasks_a_day',
      schema: z.number().int().min(1).max(20),
      default: 3,
      effectiveDated: true,
    },
    {
      // From how many days before its due day a task is urgent: Today's Three, the Today boxes and the due colours.
      key: 'work.urgent_within_days',
      group: 'settings.work',
      label: 'setting.work.urgent_within_days',
      schema: z.number().int().min(0).max(30),
      default: START_RULES.urgent_days,
    },
    {
      // How far ahead My day looks for tasks that are due.
      key: 'work.today_ahead_days',
      group: 'settings.work',
      label: 'setting.work.today_ahead_days',
      schema: z.number().int().min(0).max(60),
      default: 7,
    },
    {
      // Which done tasks are asked to be logged as an achievement: a partner's, and these priorities (by the list).
      key: 'work.achievement_nudge',
      group: 'settings.work',
      label: 'setting.work.achievement_nudge',
      schema: z
        .object({ partner: z.boolean(), priorities: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).max(20) })
        .strict(),
      default: { partner: START_RULES.nudge.partner, priorities: [...START_RULES.nudge.priorities] },
    },
    {
      // The time chips under Pick a day; the hour Tomorrow and Next week stand for; Later today, and where it stops.
      key: 'work.quick_times',
      group: 'settings.work',
      label: 'setting.work.quick_times',
      schema: z
        .object({
          chips: z
            .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
            .min(1)
            .max(10),
          morning: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          day_ends: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          later_hours: z.number().int().min(1).max(12),
        })
        .strict(),
      default: { ...START_RULES.times, chips: [...START_RULES.times.chips] },
    },
  ],
});
