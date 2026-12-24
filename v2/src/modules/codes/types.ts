// The shapes api.codes_list, api.codes_detail and api.codes_by_company answer in. Nothing here is computed:
// every figure comes from the database, from the Finance report's own counted units, by the one rule
// for which of them count for a code (finance.code_sale, V820) — never a second calculation.
// Without Finance the database leaves out revenue (collected), cost and profit: they arrive as null (V843).

export type CodeState = 'active' | 'inactive' | 'expired';

export type CodeRow = {
  id: string;
  code: string;
  valid_from: string | null;
  valid_to: string | null;
  state: CodeState;
  /** Counted sales only; empty when the code has none, never 0. */
  total_discount: number | null;
  total_collected: number | null;
  units: number;
  /** Whose code it is — the organisation it is an identifier of (null when that organisation was removed). */
  partner_id?: string | null;
  partner_name?: string | null;
  partner_name_ar?: string | null;
};

export type CodeLedgerRow = {
  /** The use recorded by hand or by a list of uses; null when the sale only carries the code (V820). */
  use_id: string | null;
  invoice_id: string;
  ref: string;
  created_on: string;
  status_word: string | null;
  /** Null when nobody recorded what the discount was. */
  discount_sar: number | null;
  source: 'promo' | 'manual' | 'invoice';
  direct_url: string | null;
  counted: boolean;
  revenue: number | null;
  cost: number | null;
  profit: number | null;
  excluded_reason: string | null;
  /** The organisation the row is recorded under — what Exclude / Include takes (Landing 32). */
  partner_id?: string | null;
  /** The row's own number — what Exclude / Include takes. */
  number?: string | null;
  /** The kind of rule that keeps the row out of the count; empty when no rule does (e.g. not fully paid). */
  excluded_by?: string | null;
  /** True when the row was excluded by hand on the row itself (Include undoes it); false when a list rule catches it. */
  excluded_row_level?: boolean;
};

export type CodeAttribution = {
  id: string;
  partner_id: string;
  partner_name: string | null;
  partner_name_ar?: string | null;
  is_promo: boolean;
};

/** One set of a code's terms (V65, V471): an empty services or channels list means all of them. */
export type CodeTerms = {
  id: string;
  fee_percent: number;
  effective_from: string;
  review_on: string | null;
  approved_by: string;
  approved_on: string;
  countries: string[];
  tiers: unknown[];
  services: { id: string; name_en: string; name_ar: string | null }[];
  channels: { id: string; name_en: string; name_ar: string | null }[];
};

export type CodeDetail = {
  id: string;
  code: string;
  valid_from: string | null;
  valid_to: string | null;
  state: CodeState;
  /** Whose code it is (null when that organisation was removed). */
  partner_id?: string | null;
  partner_name?: string | null;
  partner_name_ar?: string | null;
  /** The configured discount value (the latest code_terms row's fee_percent); empty when no terms row exists, never 0. */
  fee_percent: number | null;
  /** The code's terms, the newest first; none: it covers every service. */
  terms?: CodeTerms[];
  totals: {
    total_discount: number | null;
    total_collected: number | null;
    total_cost: number | null;
    total_profit: number | null;
    units: number;
  };
  ledger: CodeLedgerRow[];
  attributions: CodeAttribution[];
  /** True when the reader is an admin: only an admin excludes a row from the count or includes it again. */
  can_toggle?: boolean;
};

export type CompanyCodeRow = {
  partner_id: string;
  partner_name: string | null;
  partner_name_ar?: string | null;
  codes: number;
  total_discount: number | null;
  total_collected: number | null;
  total_profit: number | null;
};

export type PartnerOption = { id: string; name: string };

/**
 * What api.codes_reasons answers (Landing 66, F-12): the reason typed with each recorded use and with each partner
 * the code is shown under, who recorded it and when. A use the promo import recorded carries no reason.
 */
export type CodeReasons = {
  uses: {
    use_id: string;
    reason: string | null;
    source: 'promo' | 'manual';
    recorded_by: string | null;
    recorded_at: string | null;
  }[];
  attributions: { id: string; reason: string | null; recorded_by: string | null; recorded_at: string | null }[];
};
