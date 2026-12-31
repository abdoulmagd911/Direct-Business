import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';
import { START_RULES } from '../../core/settings/rules';

// Finance — the level on it is a setting, not a hard-coded refusal (owner decision 10 Nov 2026: "everyone can see
// what they have access to, and it can be edited in the Settings of the Commercial Workspace"). The starting levels
// below are the defaults the admin sees in Settings › People & access › Access, where any role's level can be changed
// (none / view / own / full) — the page, the menu and the figures all follow that level. Viewers start at View
// (read-only); the write controls (New invoice, Close month, Import) stay Full-gated. Team members start at FULL
// (the owner, 21 Nov: "everyone sees Finance and everyone adds and edits it; only the view-only roles see it but
// cannot edit" — this overrules Landing 34's None) — still a setting an admin may change for a role or a person,
// never a hard-coded rule. Levels: TECH-SPEC §8.
export default defineModule({
  key: 'finance',
  pages: [
    {
      key: 'finance',
      route: '/finance',
      label: 'nav.finance',
      icon: 'wallet',
      nav: { group: 'main', order: 70, tier: 'manage' },
      // The screens are built (Overview, New invoice): Create, the phone + and Ctrl K may offer New invoice (QA-556)
      built: true,
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      key: 'settings.finance',
      route: '/settings/finance',
      label: 'nav.settings.finance',
      nav: { group: 'settings', order: 50 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
  ],
  capabilities: [
    { key: 'finance.import', page: 'finance', label: 'cap.finance.import', defaults: { head: true } },
    { key: 'finance.credit', page: 'finance', label: 'cap.finance.credit', defaults: { head: true, manager: true } },
  ],
  entities: [
    // An entry is seen with Finance only, by the person who typed it too (V844: ownersNeedPage).
    // An invoice is its enterer's (Own: your own entries; an imported one is Import's — V44); its parts go with it (V157).
    {
      key: 'invoice',
      table: 'finance.invoice',
      page: 'finance',
      label: 'entity.invoice',
      owners: 'created_by',
      ownersNeedPage: true,
    },
    ...(
      [
        ['invoice_line', 'finance.invoice_line'],
        ['billing_link', 'finance.billing_link'],
        ['billing_proposal', 'finance.billing_proposal'],
        ['import_difference', 'finance.import_difference'],
        ['expense_line', 'finance.expense_line'],
        ['tax_invoice', 'finance.tax_invoice'],
        ['credit_split', 'finance.credit_split'],
        ['receipt', 'finance.receipt'],
      ] as const
    ).map(([key, table]) => ({
      key,
      table,
      page: 'finance',
      label: `entity.${key}`,
      owners: `${table}_owners`,
      ownersNeedPage: true,
    })),
    // A closed month and its snapshot (V610): the person who closed it.
    {
      key: 'month_close',
      table: 'finance.month_close',
      page: 'finance',
      label: 'entity.month_close',
      owners: 'created_by',
      ownersNeedPage: true,
    },
    // The exclusion rules (D16): Settings → Finance, admins (V97).
    {
      key: 'exclusion_rule',
      table: 'finance.exclusion_rule',
      page: 'settings.finance',
      label: 'entity.exclusion_rule',
    },
    // The merge list (Landing 32): a client ID or a discount code counted under a named organisation —
    // Settings → Finance, admins. Typed by the owner, never seeded.
    {
      key: 'merge_rule',
      table: 'finance.merge_rule',
      page: 'settings.finance',
      label: 'entity.merge_rule',
    },
    // The Finance lists (§3.6): Settings → Finance, admins (V97).
    ...(
      [
        ['status_map', 'finance.status_map'],
        ['expense_status_word', 'finance.expense_status_word'],
        ['service', 'finance.service'],
        ['product', 'finance.product'],
        ['wallet_rule', 'finance.wallet_rule'],
        ['commission_word', 'finance.commission_word'],
        ['commission_kind', 'finance.commission_kind'],
        ['item_service', 'finance.item_service'],
        ['item_class', 'finance.item_class'],
      ] as const
    ).map(([key, table]) => ({ key, table, page: 'settings.finance', label: `entity.${key}`, list: true })),
    // Two lists a person with Full on Finance keeps, logged and undoable (V627; V613, V622): the channels and the
    // import's column map. On the finance page, shown in Settings → Finance. The products stay admins' (QA-534): Full on
    // Finance sets only their no-supplier-cost flag, through api.finance_no_supplier_cost_set.
    ...(
      [
        ['channel', 'finance.channel'],
        ['import_map', 'finance.import_map'],
      ] as const
    ).map(([key, table]) => ({
      key,
      table,
      page: 'finance',
      shownIn: 'settings.finance',
      label: `entity.${key}`,
      list: true,
    })),
  ],
  // A tender's signed value is sales credit only, one way, with no setting (V619 answering Q46).
  settings: [
    {
      // V415: an invoice with no due date of its own is due this many days after it was issued.
      key: 'finance.collection_due_days',
      group: 'settings.finance',
      label: 'setting.finance.collection_due_days',
      schema: z.number().int().min(0).max(365),
      default: 30,
      effectiveDated: true,
    },
    {
      // D23: the pass-through lines of a unit with no approved expense are shown as a flagged estimate, apart.
      key: 'finance.cost_estimate',
      group: 'settings.finance',
      label: 'setting.finance.cost_estimate',
      schema: z.boolean(),
      default: true,
      effectiveDated: true,
    },
    {
      // V401: a client with no fully paid invoice in this many days tells its account manager, once per silence.
      key: 'finance.quiet_client_days',
      group: 'settings.finance',
      label: 'setting.finance.quiet_client_days',
      schema: z.number().int().min(1).max(365),
      default: 60,
      effectiveDated: true,
    },
    {
      // V4, V501: what "Commercial revenue" (finance.commercial_revenue) counts, read as of each month. Its value is
      // decided at go-live and nothing waits for it: revenue as the basis, every service and client type, commissions in.
      key: 'finance.revenue_definition',
      group: 'settings.finance',
      label: 'setting.finance.revenue_definition',
      schema: z
        .object({
          basis: z.enum(['revenue', 'margin']),
          services: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).max(50),
          client_types: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).max(50),
          commissions: z.boolean(),
        })
        .strict(),
      default: { basis: 'revenue', services: [], client_types: [], commissions: true },
      effectiveDated: true,
    },
    {
      // Landing 63 (A1): an amount typed by hand on an invoice, a line or an expense may be below zero only while this
      // is on. Off to start with — a negative price was once kept as a real invoice. The row door reads it.
      key: 'finance.entry_negative_amounts',
      group: 'settings.finance',
      label: 'setting.finance.entry_negative_amounts',
      schema: z.boolean(),
      default: false,
      effectiveDated: true,
    },
    {
      // §3.3: an invoice still owed this many days after it was issued tells the client's account manager, once.
      key: 'finance.unpaid_alert_days',
      group: 'settings.finance',
      label: 'setting.finance.unpaid_alert_days',
      schema: z.number().int().min(1).max(365),
      default: 45,
      effectiveDated: true,
    },
    {
      // V746: where each band of "Outstanding and how old" ends, in days since the invoice was issued.
      key: 'finance.ageing_days',
      group: 'settings.finance',
      label: 'setting.finance.ageing_days',
      schema: z
        .object({
          first: z.number().int().min(1).max(365),
          second: z.number().int().min(2).max(730),
          third: z.number().int().min(3).max(1095),
        })
        .strict(),
      default: { first: 30, second: 60, third: 90 },
      effectiveDated: true,
    },
    {
      // V746: Payments figures older than this many days are said as "not refreshed since".
      key: 'finance.payments_stale_days',
      group: 'settings.finance',
      label: 'setting.finance.payments_stale_days',
      schema: z.number().int().min(0).max(60),
      default: START_RULES.stale_days,
      effectiveDated: true,
    },
  ],
});
