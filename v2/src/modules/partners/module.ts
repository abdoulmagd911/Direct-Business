import { z } from 'zod';
import { defineModule } from '../../core/registry/define-module';

// Organisations — Partners, and Suppliers & partners: one record, two sides (V98); helpers, not locks (D7, V26).
// Levels: TECH-SPEC §8.
export default defineModule({
  key: 'partners',
  pages: [
    // One organisation record, two sides (V98): each side's list is its own page, with its own access and capabilities.
    // P3-9: the lists live at /partners and /suppliers; a record opens as /partners/[id] or /suppliers/[id] (the same
    // organisation, the opened side first). A plain /partners/[id] link lands on the side the reader may see — the
    // record page sends a reader with no Partner-side access on to /suppliers/[id].
    {
      key: 'clients',
      route: '/partners',
      label: 'nav.clients',
      icon: 'building-2',
      nav: { group: 'main', order: 30, tier: 'work' },
      built: true,
      // Landing 55: a team member starts at Own — they change the organisations whose side they own (the design of 22 Nov)
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      key: 'suppliers_partners',
      route: '/suppliers',
      label: 'nav.suppliers_partners',
      icon: 'handshake',
      nav: { group: 'main', order: 31, tier: 'work', tabOf: 'clients' },
      built: true,
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      key: 'settings.partners',
      route: '/settings/partners',
      label: 'nav.settings.partners',
      nav: { group: 'settings', order: 30 },
      levels: ['none', 'full'],
      defaults: { admin: 'full' },
    },
    {
      // All files (Phase 3): one archive of every file, read-only in itself — a file is opened, downloaded or
      // removed from its own record. No nav entry of its own: the drawer entry is the "All files" link, and
      // Ctrl K lists it. Role defaults as for the Tasks page.
      key: 'files',
      route: '/files',
      label: 'nav.files',
      built: true,
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
    {
      // A company's Finance tab (Landing 25, F-A/A1): the tab's saved views ("Partner result" and the ones a
      // person saves) live under this page, so they never leak onto the Finance page or the Partners list — a
      // saved view is read and written only under its own page (core.view_save / core.views ask the page).
      // No nav entry of its own: the tab is reached from the record. Role defaults as for Finance.
      key: 'partner_finance',
      route: '/partners/[id]?tab=finance',
      label: 'partners.companyFinance.page',
      built: true,
      // a team member starts at Own, as on Finance itself (Landing 56: their own clients' entries); a viewer only reads
      defaults: { admin: 'full', head: 'full', manager: 'full', member: 'own', viewer: 'view' },
    },
  ],
  entities: [
    // An organisation's records go by the pages of its sides (partner.row_level — V98): the whole record by the sides
    // it has on, a side's own rows (and client IDs, codes, credit) by that side's page.
    ...(
      [
        ['partner', 'partner.partner', 'partner.partner_owners'],
        ['partner_side', 'partner.partner_side', 'partner.partner_side_owners'],
        ['side_status', 'partner.side_status_change', 'partner.side_status_change_owners'],
        ['side_owner', 'partner.side_owner', 'partner.side_owner_owners'],
        ['identifier', 'partner.identifier', 'partner.identifier_owners'],
        ['match_pin', 'partner.match_pin', 'partner.match_pin_owners'],
        ['contact', 'partner.contact', 'partner.contact_owners'],
        ['partner_merge', 'partner.merge', undefined],
        ['contract', 'partner.contract', 'partner.contract_owners'],
        ['contract_terms', 'partner.contract_term', 'partner.contract_term_owners'],
        ['reference', 'partner.reference', 'partner.reference_owners'],
      ] as const
    ).map(([key, table, owners]) => ({
      key,
      table,
      page: 'clients',
      label: `entity.${key}`,
      ...(owners ? { owners } : {}),
      level: 'partner.row_level',
      // A side's status changes are its history: never rewritten, not even by retiring a reason (V161).
      ...(key === 'side_status' ? { history: true } : {}),
    })),
    // A client's credit limit is Finance's to show (V136, V589), so no `owners`, who would see it without Finance.
    {
      key: 'credit_limit',
      table: 'partner.credit_limit',
      page: 'clients',
      label: 'entity.credit_limit',
      level: 'partner.credit_limit_level',
    },
    // Client-side matters with no organisation of their own (V65, D25).
    { key: 'code_terms', table: 'partner.code_terms', page: 'clients', label: 'entity.code_terms' },
    {
      key: 'campaign_code',
      table: 'partner.campaign_code',
      page: 'clients',
      label: 'entity.campaign_code',
      owners: 'owner_id',
    },
    { key: 'individual_name', table: 'partner.individual_name', page: 'clients', label: 'entity.individual_name' },
    {
      key: 'identifier_block',
      table: 'partner.identifier_block',
      page: 'settings.partners',
      label: 'entity.identifier_block',
    },
    { key: 'side_field', table: 'partner.side_field', page: 'settings.partners', label: 'entity.side_field' },
    ...(
      [
        ['side_type', 'partner.side_type'],
        ['side_tier', 'partner.side_tier'],
        ['side_status_reason', 'partner.side_status_reason'],
        ['contact_role', 'partner.contact_role'],
        ['activity_type', 'partner.activity_type'],
        ['internal_counterpart', 'partner.internal_counterpart'],
        ['activity_outcome', 'partner.activity_outcome'],
        ['contract_term', 'partner.term'],
        ['code_channel', 'partner.code_channel'],
      ] as const
    ).map(([key, table]) => ({ key, table, page: 'settings.partners', label: `entity.${key}`, list: true })),
  ],
  settings: [
    {
      // V95: the record page's header figures (up to five), which the hover card and the phone card reuse.
      key: 'record.header_figures.partner',
      group: 'settings.partners',
      label: 'setting.record.header_figures.partner',
      schema: z
        .array(z.enum(['last_activity', 'next_step', 'contracts', 'contacts', 'files', 'notes', 'client_since']))
        .max(5),
      default: ['last_activity', 'next_step', 'contracts', 'contacts', 'files'],
    },
    {
      key: 'partner.id_format',
      group: 'settings.partners',
      label: 'setting.partner.id_format',
      schema: z
        .object({ prefix: z.string().regex(/^[A-Z][A-Z0-9-]*$/), width: z.number().int().min(3).max(8) })
        .strict(),
      default: { prefix: 'DK-P', width: 4 },
    },
    {
      key: 'partner.name_stop_words',
      group: 'settings.partners',
      label: 'setting.partner.name_stop_words',
      schema: z.array(z.string().min(1)),
      default: ['شركة', 'مؤسسة', 'company', 'co', 'corp', 'corporation', 'ltd', 'limited', 'llc', 'inc', 'est'],
    },
    {
      key: 'partner.contract_reminder_days',
      group: 'settings.partners',
      label: 'setting.partner.contract_reminder_days',
      schema: z.array(z.number().int().min(1).max(365)).min(1).max(6),
      default: [60, 30, 7],
    },
    {
      key: 'partner.contract_expiring_from_days',
      group: 'settings.partners',
      label: 'setting.partner.contract_expiring_from_days',
      schema: z.number().int().min(1).max(365),
      default: 30,
    },
    {
      // Who hears that a contract is expiring: the side's owner (account manager, relationship owner), the followers,
      // and the head of the owner's department (the commercial manager).
      key: 'partner.contract_notify',
      group: 'settings.partners',
      label: 'setting.partner.contract_notify',
      schema: z
        .object({ account_manager: z.boolean(), followers: z.boolean(), commercial_manager: z.boolean() })
        .strict(),
      default: { account_manager: true, followers: true, commercial_manager: false },
    },
    {
      // At a contract's first reminder the daily job makes its renewal task for the side's owner (V56).
      key: 'partner.contract_renewal_task',
      group: 'settings.partners',
      label: 'setting.partner.contract_renewal_task',
      schema: z.boolean(),
      default: true,
    },
    {
      key: 'partner.logo_fallback',
      group: 'settings.partners',
      label: 'setting.partner.logo_fallback',
      schema: z.enum(['monogram', 'blank']),
      default: 'monogram',
    },
    {
      // V488: after a hand-over the previous owner follows the organisation this many days (0: not at all).
      key: 'work.handover_follow_days',
      group: 'settings.partners',
      label: 'setting.work.handover_follow_days',
      schema: z.number().int().min(0).max(365),
      default: 30,
    },
    {
      key: 'partner.stale_after_days',
      group: 'settings.partners',
      label: 'setting.partner.stale_after_days',
      schema: z.number().int().min(1).max(365),
      default: 21,
    },
    {
      // V477: a client is active with a counted invoice inside this many days.
      key: 'partner.active_client_days',
      group: 'settings.partners',
      label: 'setting.partner.active_client_days',
      schema: z.number().int().min(1).max(365),
      default: 90,
    },
    {
      // V471: two live codes of one organisation never share a service on the same day (off: they may).
      key: 'partner.one_code_per_service',
      group: 'settings.partners',
      label: 'setting.partner.one_code_per_service',
      schema: z.boolean(),
      default: true,
    },
    {
      // How many Payments client IDs of each kind an organisation may hold without a close date (V422, V434); a kind
      // left out is unlimited — tender IDs, by default.
      key: 'partner.open_client_ids',
      group: 'settings.partners',
      label: 'setting.partner.open_client_ids',
      schema: z
        .object({
          prepaid: z.number().int().min(1).optional(),
          postpaid: z.number().int().min(1).optional(),
          tender: z.number().int().min(1).optional(),
        })
        .strict(),
      default: { prepaid: 1, postpaid: 1 },
    },
  ],
  capabilities: [
    // Per side (V98): the same three powers on the Partner side and on the Supplier & partner side.
    ...(['clients', 'suppliers_partners'] as const).flatMap((page) => [
      {
        key: `${page}.identify`,
        page,
        label: `cap.${page}.identify`,
        defaults: { head: true, manager: true },
      },
      { key: `${page}.merge`, page, label: `cap.${page}.merge`, defaults: { head: true } },
      { key: `${page}.assign`, page, label: `cap.${page}.assign`, defaults: { head: true, manager: true } },
      // P1b (FIX-01 F100/F138 — own records only): a Member may bulk-assign organisations they own on the side.
      // The door checks the ownership per row (partner.bulk_assign); the per-record picker stays on `${page}.assign`.
      {
        key: `${page}.assign_own`,
        page,
        label: `cap.${page}.assign_own`,
        defaults: { head: true, manager: true, member: true },
      },
    ]),
    {
      key: 'finance.credit_control',
      page: 'clients',
      label: 'cap.finance.credit_control',
      defaults: { head: true },
    },
  ],
});
