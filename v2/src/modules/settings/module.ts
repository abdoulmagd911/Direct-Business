import { z } from 'zod';
import { DEFAULT_THEMES, THEMES } from '../../core/prefs';
import { ACCENT_COLOR, ACCENT_KEY, MAY_CHANGE, START_LOOK } from '../../core/prefs/look';
import { defineModule } from '../../core/registry/define-module';
import { START_RULES } from '../../core/settings/rules';

// Every kind of notification (TECH-SPEC §3.3); an admin can switch a kind off for everyone, or a department.
export const NOTIFICATION_KINDS = [
  'assigned',
  'helper_added',
  'mentioned',
  'changed_by_other',
  'followed_change',
  'decision_needed',
  'report_issued',
  'report_for_review',
  'appraisal_step',
  'import_done',
  'alert_contract_expiring',
  'alert_kpi_behind',
  'alert_invoice_unpaid',
  'alert_kpi_checkin',
  'alert_activity_stale',
  'alert_file_review',
  'reminder',
  'note_mention',
  'escalated',
  'alert_project_no_update',
  'alert_due_tomorrow',
  'alert_quiet_client',
  'task_commented',
  'commented',
  'asked',
  // FIX-37 F008: an answer to a question I asked (00022 pushes it) — after 'asked', matching the constraint order.
  'question_answered',
  'escalation_acknowledged',
  'alert_weekly_unlogged',
] as const;

/** The eight a work-tier person sees in My profile, and the only ones on for them from the start (V217, cut 6 — deliberately extended to eight in the fix round, 9 Nov 2026, so the weekly unlogged alert can be switched off for work-tier roles). */
export const WORK_NOTIFICATION_KINDS = [
  'assigned',
  'helper_added',
  'mentioned',
  'decision_needed',
  'changed_by_other',
  'reminder',
  'note_mention',
  'alert_weekly_unlogged',
] as const satisfies readonly (typeof NOTIFICATION_KINDS)[number][];

// Settings: My profile (every person's own — it cannot be switched off) and App — admins only, levels none / Full, like
// every Settings page (V97) — and Activity (the change log), whose key is not a Settings key, so heads and managers keep
// their View; where its entry sits is the screens' (V138). Levels: TECH-SPEC §8.
export default defineModule({
  key: 'settings',
  pages: [
    {
      // My profile is everyone's, reached from the profile chip — not a Settings group (V97); no drawer entry.
      key: 'settings.profile',
      route: '/profile',
      label: 'nav.settings.profile',
      levels: ['own'],
      defaults: { admin: 'own', head: 'own', manager: 'own', member: 'own', viewer: 'own' },
    },
    {
      key: 'settings.app',
      route: '/settings/app',
      label: 'nav.settings.app',
      nav: { group: 'settings', order: 70 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
    {
      // Look (Landing 80, V674): the modes and accents offered, what new people start with, what each person may change.
      key: 'settings.look',
      route: '/settings/look',
      label: 'nav.settings.look',
      nav: { group: 'settings', order: 72 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
    {
      // Modules (V513, V847): one on/off switch per module.
      key: 'settings.modules',
      route: '/settings/modules',
      label: 'nav.settings.modules',
      nav: { group: 'settings', order: 74 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
    {
      // Activity is its own page (V97): the change log, the settings log with Revert, the sign-in log.
      key: 'activity',
      route: '/activity',
      label: 'nav.activity',
      icon: 'history',
      nav: { group: 'main', order: 110, tier: 'manage', from: 'head', tabOf: 'overview' },
      built: true,
      defaults: { admin: 'full', head: 'view', manager: 'view' },
    },
  ],
  entities: [
    {
      key: 'profile',
      table: 'core.person_profile',
      page: 'settings.profile',
      label: 'entity.profile',
      owners: 'person_id',
    },
    { key: 'setting', table: 'core.setting', page: 'settings.app', label: 'entity.setting' },
    { key: 'setting_def', table: 'core.setting_def', page: 'settings.app', label: 'entity.setting_def' },
    { key: 'module_switch', table: 'core.module_switch', page: 'settings.modules', label: 'entity.module_switch' },
    { key: 'wording', table: 'core.wording', page: 'settings.app', label: 'entity.wording' },
    { key: 'saved_view', table: 'core.saved_view', page: null, label: 'entity.saved_view', owners: 'owner_id' },
    // Files and notes belong to whatever record they are linked to: seen and changed as it allows (V150, V152).
    { key: 'file_kind', table: 'core.file_kind', page: 'settings.app', label: 'entity.file_kind', list: true },
    {
      key: 'file',
      table: 'core.file',
      page: null,
      label: 'entity.file',
      owners: 'created_by',
      visible: 'core.file_visible_as',
    },
    {
      key: 'file_link',
      table: 'core.file_link',
      page: null,
      label: 'entity.file_link',
      owners: 'created_by',
      visible: 'core.file_link_visible',
    },
    {
      key: 'note',
      table: 'core.note',
      page: null,
      label: 'entity.note',
      owners: 'core.note_owners',
      visible: 'core.note_visible',
      level: 'core.note_level',
      // What happened stays as it was logged: retiring an activity type or outcome leaves its notes alone (V161).
      history: true,
    },
    {
      // A comment belongs to whatever record it is written on: seen and changed as it allows (Phase 2). Its page
      // follows the parent record, so page is null; history is false — a comment is the discussion itself, not a
      // change to log.
      key: 'comment',
      table: 'core.comment',
      page: null,
      label: 'entity.comment',
      owners: 'core.comment_owners',
      visible: 'core.comment_visible',
      level: 'core.comment_level',
      // V762: an ask for feedback or help is its people's alone, an admin included only when named (V524's rule)
      ruleOnly: true,
      history: false,
    },
    {
      key: 'mention',
      table: 'core.mention',
      page: null,
      label: 'entity.mention',
      visible: 'core.mention_visible',
      level: 'core.mention_level',
    },
  ],
  settings: [
    {
      key: 'app.arabic_enabled',
      group: 'settings.app',
      label: 'setting.app.arabic_enabled',
      schema: z.boolean(),
      default: false,
    },
    {
      // The day the app goes live (V400): an entry that happened on or after it and was logged more than
      // work.late_days later is "logged late". Empty: nothing is late yet.
      key: 'app.go_live_on',
      group: 'settings.app',
      label: 'setting.app.go_live_on',
      schema: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
      default: '',
    },
    {
      // The mode new people start with. Changed on Settings → Look since Landing 80; Turquoise is never a default.
      key: 'app.default_theme',
      group: 'settings.look',
      label: 'setting.app.default_theme',
      schema: z.enum(DEFAULT_THEMES),
      default: 'light',
    },
    {
      // The menu's order for everyone, as page keys (V894); empty is the order the pages are declared in. It decides
      // places only: who sees a page stays with access and the module switches.
      key: 'app.menu_order',
      group: 'settings.modules',
      label: 'setting.app.menu_order',
      schema: z.array(z.string().regex(/^[a-z][a-z_]*$/)).max(40),
      default: [],
    },
    {
      // The look as one value, so one Save and one Undo: core.look_check refuses an accent nobody could read.
      key: 'app.look',
      group: 'settings.look',
      label: 'setting.app.look',
      schema: z.object({
        modes: z.array(z.enum(THEMES)),
        accents: z
          .array(
            z.object({
              key: z.string().regex(ACCENT_KEY),
              name_en: z.string().min(1).max(30),
              name_ar: z.string().min(1).max(30),
              color: z.string().regex(ACCENT_COLOR),
              shown: z.boolean(),
            }),
          )
          .max(24),
        default_accent: z.string().regex(ACCENT_KEY),
        may_change: z.enum(MAY_CHANGE),
      }),
      default: START_LOOK,
    },
    {
      key: 'app.default_density',
      group: 'settings.app',
      label: 'setting.app.default_density',
      schema: z.enum(['comfortable', 'compact']),
      default: 'comfortable',
    },
    {
      // The start page of everyone who has not chosen their own (ACC-091, V214, QA-207): a page of the main
      // navigation; a person who may not see it lands on My day.
      key: 'app.default_start_page',
      group: 'settings.app',
      label: 'setting.app.default_start_page',
      schema: z.enum([
        'my_day',
        'overview',
        'clients',
        'suppliers_partners',
        'pipeline',
        'projects',
        'tasks',
        'finance',
        'kpis',
        'reports',
        'appraisal',
        'activity',
      ]),
      default: 'my_day',
    },
    {
      key: 'audit.recently_deleted_days',
      group: 'settings.app',
      label: 'setting.audit.recently_deleted_days',
      schema: z.number().int().min(1).max(365),
      default: 30,
    },
    {
      key: 'audit.undo_window_hours',
      group: 'settings.app',
      label: 'setting.audit.undo_window_hours',
      schema: z.number().int().min(1).max(168),
      default: 24,
    },
    {
      key: 'core.file_download_display_name',
      group: 'settings.app',
      label: 'setting.core.file_download_display_name',
      schema: z.boolean(),
      default: true,
    },
    {
      key: 'core.file_keep_original_name',
      group: 'settings.app',
      label: 'setting.core.file_keep_original_name',
      schema: z.boolean(),
      default: true,
    },
    {
      key: 'files.allowed_types',
      group: 'settings.app',
      label: 'setting.files.allowed_types',
      schema: z.array(z.string().regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/)).min(1),
      default: [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'text/csv',
        'text/plain',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ],
    },
    {
      key: 'files.max_mb',
      group: 'settings.app',
      label: 'setting.files.max_mb',
      schema: z.number().int().min(1).max(50),
      default: 20,
    },
    {
      key: 'notify.kinds_enabled',
      group: 'settings.app',
      label: 'setting.notify.kinds_enabled',
      schema: z.array(z.enum(NOTIFICATION_KINDS)),
      default: [...NOTIFICATION_KINDS],
    },
    {
      // Landing 31 (the owner's decision of 16 Nov 2026): the credit limit of every postpaid client whose record sets
      // none of its own — whole riyals, in Settings → Finance. Everyone reads it; a manager, a head of department and
      // an admin change it, through its own door (api.finance_credit_limit_set), not through the settings page.
      key: 'finance.credit_limit',
      group: 'settings.finance',
      label: 'setting.finance.credit_limit',
      schema: z.number().int().min(1).max(1_000_000_000),
      default: 1_250_000,
    },
    {
      key: 'nudge.weekly_time',
      group: 'settings.app',
      label: 'setting.nudge.weekly_time',
      schema: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      default: '11:00',
    },
    {
      // Landing 84: the hour a snoozed notice comes back, how many days "For a week" is, and the longest snooze. The
      // longest is at least a week more than "For a week", which moves to a working day (core.setting_limits_check).
      key: 'notify.snooze',
      group: 'settings.app',
      label: 'setting.notify.snooze',
      schema: z
        .object({
          back_at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          week_days: z.number().int().min(2).max(60),
          longest_days: z.number().int().min(9).max(365),
        })
        .strict(),
      default: START_RULES.snooze,
    },
  ],
  capabilities: [
    // Restricted files (IBAN letters, agreements — D10): heads and managers by default, admins always (§3.4).
    {
      key: 'files.restricted',
      page: 'settings.app',
      label: 'cap.files.restricted',
      defaults: { head: true, manager: true },
    },
    // Landing 40 (per-member settings): "Edit someone else's work" — an extra set on one person's record. No role
    // holds it by default: a role's own levels already say whose work its people edit.
    { key: 'records.edit_others', page: 'settings.app', label: 'cap.records.edit_others', defaults: {} },
  ],
});
