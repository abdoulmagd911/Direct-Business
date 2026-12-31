-- Tracker row 49 (V820): one rule for which sales count for a discount code, read by every screen that shows a code's money.
-- A sale counts for a code when it carries the code (one held on its booking day, V28), or when a use of the code was
-- recorded on it by hand; once for each code. What a sale is, and whether it counts, stays finance.counted_unit's to say:
-- no figure of Finance itself changes.

create view finance.code_sale with (security_invoker = true) as
with cu as materialized (select * from finance.counted_unit),
-- the code of an imported sale, as Finance reads it: its own row's or its invoice row's, a closed month's as it was kept
coded as materialized (select u.id, norm.code_key(u.source_promo) as code_key, u.source_promo, u.promo_discount_sar
                       from finance.import_unit u where u.source_promo is not null),
-- an invoice recorded here that Finance counts by its imported copy instead (it is not paid here, or its month was closed
-- before): what a person typed on it is the copy's. The copy is found by its number and organisation; its kind changes
-- when the transaction list arrives, so it only breaks a tie
stands_for as materialized (
  select distinct on (i.id) i.id as invoice_id, i.code_key, i.discount_code_raw, u as unit
  from finance.invoice i
  join cu u on u.source = 'import' and u.number = i.ref
  where i.deleted_at is null and i.kind in ('transaction', 'standalone', 'billing')
    and (i.code_key is not null or exists (select 1 from finance.code_use s where s.invoice_id = i.id and s.deleted_at is null))
    and not exists (select 1 from cu x where x.source = 'recorded' and x.id = i.id)
    and exists (select 1 from finance.partner_match(i.id) q where q.partner_id = u.partner_id)
  order by i.id, (u.unit_kind = case when i.kind = 'transaction' then 'transaction' else 'standalone' end) desc, u.id
),
carries as (
  select u as unit, i.code_key, i.discount_code_raw as code, null::numeric as discount_sar
  from cu u join finance.invoice i on i.id = u.id where u.source = 'recorded' and i.code_key is not null
  union all
  select u, r.code_key, r.source_promo, r.promo_discount_sar
  from cu u join coded r on r.id = u.id where u.source = 'import' and r.code_key is not null
  union all
  select t.unit, t.code_key, t.discount_code_raw, null from stands_for t where t.code_key is not null
),
uses as (
  select u as unit, s.id as use_id, s.code_id, s.discount_sar, s.created_at
  from finance.code_use s join cu u on u.source = 'recorded' and u.id = s.invoice_id where s.deleted_at is null
  union all
  select t.unit, s.id, s.code_id, s.discount_sar, s.created_at
  from finance.code_use s join stands_for t on t.invoice_id = s.invoice_id where s.deleted_at is null
),
-- kept whole, so asking for one code does not make the joins above be worked out row by row
named as materialized (
  select (k.unit).source, (k.unit).id, (k.unit).unit_kind, k.unit, k.code_key, coalesce(d.value_raw, k.code) as code, d.id as code_id, d.partner_id as holder_id,
         c.id as campaign_code_id, null::uuid as use_id, k.discount_sar, null::timestamptz as used_at
  from carries k
  left join partner.identifier d on d.kind = 'discount_code' and d.value_key = k.code_key and d.deleted_at is null
    and (d.valid_from is null or d.valid_from <= (k.unit).day) and (d.valid_to is null or (k.unit).day <= d.valid_to)
  left join partner.campaign_code c on c.code_key = k.code_key and c.deleted_at is null
    and (c.valid_from is null or c.valid_from <= (k.unit).day) and (c.valid_to is null or (k.unit).day <= c.valid_to)
  union all
  select (s.unit).source, (s.unit).id, (s.unit).unit_kind, s.unit, d.value_key, d.value_raw, d.id, d.partner_id, null, s.use_id, s.discount_sar, s.created_at
  from uses s join partner.identifier d on d.id = s.code_id and d.kind = 'discount_code' and d.deleted_at is null
),
-- (the unit goes along whole: looking it up again would go through all of them for every row)
-- once for each code: a use a person recorded says whose the code was, before the day does; of several, the newest
once as (
  select distinct on (n.source, n.id, n.unit_kind, n.code_key) n.*,
         pg_catalog.max(n.discount_sar) filter (where n.use_id is null)
           over (partition by n.source, n.id, n.unit_kind, n.code_key) as carried_discount
  from named n
  order by n.source, n.id, n.unit_kind, n.code_key, (n.use_id is not null) desc, n.used_at desc, n.use_id, (n.code_id is not null) desc,
           n.code_id, n.campaign_code_id
)
select o.source, o.id, o.unit_kind, (o.unit).number, (o.unit).partner_id, (o.unit).day, (o.unit).month_on, (o.unit).revenue,
       (o.unit).cost, (o.unit).provisional, o.code_key, o.code, o.code_id, o.holder_id, o.campaign_code_id, o.use_id,
       coalesce(o.discount_sar, o.carried_discount) as discount_sar
from once o;
revoke all on finance.code_sale from public;
comment on view finance.code_sale is
  'V820: every counted sale of every discount code, once for each code. The one place that says which sales count for a code: read it, never copy it.';

create or replace view finance.sales_by_code with (security_invoker = true) as
select h.code_key, pg_catalog.min(h.code) as code, h.month_on,
       case when h.holder_id is not null then 'partner' when h.campaign_code_id is not null then 'campaign' else 'unknown' end as held_by,
       h.holder_id as partner_id, h.campaign_code_id, pg_catalog.count(*)::int as units,
       pg_catalog.sum(h.revenue) as revenue,
       -- a sale whose cost is not known yet has no profit, as on the code's own page
       pg_catalog.sum(h.revenue - h.cost) filter (where not h.provisional) as profit,
       (select t.fee_percent from partner.code_terms t
        where t.deleted_at is null and t.effective_from <= (h.month_on + interval '1 month' - interval '1 day')::date
          and (t.identifier_id = h.code_id or t.campaign_code_id = h.campaign_code_id)
        order by t.effective_from desc, t.created_at desc limit 1) as fee_percent
from finance.code_sale h
group by h.code_key, h.month_on, h.holder_id, h.campaign_code_id, h.code_id;

alter function finance.sales_by_code_list(date, date) set jit = off;

CREATE OR REPLACE FUNCTION finance.codes_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
begin
  perform authz.require('codes', 'view');
  return coalesce((
    with sale as materialized (select s.* from finance.code_sale s where s.code_id is not null),
    money as (select s.code_id, pg_catalog.sum(s.revenue) as total_collected, pg_catalog.count(*)::int as units
              from sale s group by s.code_id),
    -- the discount once for each invoice: one can carry more than one counted unit
    disc as (select o.code_id, pg_catalog.sum(o.discount_sar) as total_discount
             from (select distinct s.code_id, s.source, s.id, s.discount_sar from sale s) o group by o.code_id)
    select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.total_discount desc nulls last, r.code)
    from (
      select d.id, d.value_raw as code, d.valid_from, d.valid_to,
             finance.code_state(d.valid_from, d.valid_to) as state,
             disc.total_discount, money.total_collected, coalesce(money.units, 0) as units,
             -- whose code it is
             p.id as partner_id, p.trade_name_en as partner_name, p.trade_name_ar as partner_name_ar
      from partner.identifier d
      left join partner.partner p on p.id = d.partner_id and p.deleted_at is null
      left join money on money.code_id = d.id
      left join disc on disc.code_id = d.id
      where d.kind = 'discount_code' and d.deleted_at is null
    ) r), '[]'::jsonb);
end
$function$;

CREATE OR REPLACE FUNCTION finance.codes_detail(p_code uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  code_row partner.identifier;
  owner_row partner.partner;
begin
  perform authz.require('codes', 'view');
  select * into code_row from partner.identifier d
  where d.id = p_code and d.kind = 'discount_code' and d.deleted_at is null;
  if code_row.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select * into owner_row from partner.partner p where p.id = code_row.partner_id and p.deleted_at is null;
  return (
  with every as materialized (select s.* from finance.code_sale s where s.code_key = code_row.value_key),
  sale as materialized (
    -- the code's counted sales, one row for each invoice (one can carry more than one counted unit)
    select s.source, s.id, pg_catalog.min(s.number) as number, pg_catalog.min(s.partner_id::text)::uuid as partner_id,
           pg_catalog.min(s.day) as day, pg_catalog.min(s.use_id::text)::uuid as use_id, pg_catalog.max(s.discount_sar) as discount_sar,
           pg_catalog.count(*)::int as units, pg_catalog.sum(s.revenue) as revenue,
           -- Landing 32: a unit whose cost is not known yet (provisional) has no cost — empty, never 0
           pg_catalog.sum(s.cost) filter (where not s.provisional) as cost,
           pg_catalog.sum(s.revenue - s.cost) filter (where not s.provisional) as profit
    from every s where s.code_id = code_row.id group by s.source, s.id)
  select pg_catalog.jsonb_build_object(
    'id', code_row.id,
    -- Landing 32: whether the reader may Exclude / Include a use's row (admins)
    'can_toggle', authz.is_admin(),
    'code', code_row.value_raw,
    'valid_from', code_row.valid_from,
    'valid_to', code_row.valid_to,
    'state', finance.code_state(code_row.valid_from, code_row.valid_to),
    -- whose code it is
    'partner_id', owner_row.id,
    'partner_name', owner_row.trade_name_en,
    'partner_name_ar', owner_row.trade_name_ar,
    'fee_percent', (
      select t.fee_percent from partner.code_terms t
      where t.identifier_id = code_row.id and t.deleted_at is null
      order by t.effective_from desc, t.created_at desc, t.id desc limit 1),
    -- the code's terms, the newest first (V65, V781): what it covers, through which channels, and who approved it
    'terms', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'fee_percent', t.fee_percent, 'effective_from', t.effective_from, 'review_on', t.review_on,
        'approved_by', t.approved_by, 'approved_on', t.approved_on, 'countries', t.countries, 'tiers', t.tiers,
        'services', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'name_en', s.name_en,
                      'name_ar', s.name_ar) order by s.sort, s.name_en) from finance.service s where s.id = any (t.services)), '[]'::jsonb),
        'channels', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'name_en', c.name_en,
                      'name_ar', c.name_ar) order by c.sort, c.name_en) from partner.code_channel c where c.id = any (t.channels)), '[]'::jsonb))
        order by t.effective_from desc, t.created_at desc, t.id desc)
      from partner.code_terms t where t.identifier_id = code_row.id and t.deleted_at is null), '[]'::jsonb),
    'totals', (select pg_catalog.jsonb_build_object(
      'total_discount', pg_catalog.sum(s.discount_sar), 'total_collected', pg_catalog.sum(s.revenue),
      'total_cost', pg_catalog.sum(s.cost), 'total_profit', pg_catalog.sum(s.profit),
      'units', coalesce(pg_catalog.sum(s.units), 0)::int) from sale s),
    'ledger', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l) order by l.counted desc, l.created_on, l.ref, l.invoice_id)
      from (
        select s.use_id, s.id as invoice_id, s.number as ref, s.day as created_on,
               coalesce(i.status_raw, w.status_text) as status_word, s.discount_sar, coalesce(u.source, 'invoice') as source,
               coalesce(u.direct_url, w.direct_url) as direct_url, true as counted, s.revenue, s.cost, s.profit,
               null::text as excluded_reason, s.partner_id, s.number, null::text as excluded_by, false as excluded_row_level
        from sale s
        left join finance.invoice i on s.source = 'recorded' and i.id = s.id
        left join work.import_record w on s.source = 'import' and w.id = s.id
        left join finance.code_use u on u.id = s.use_id
        union all
        -- recorded here with the code or a use of it, and not counted: listed with why, in no total. A rule that hides an
        -- invoice hides the one that only carries the code; a use somebody recorded stays to be seen and removed.
        select u.id, i.id, i.ref, i.created_on, i.status_raw, u.discount_sar, coalesce(u.source, 'invoice'), u.direct_url, false,
               null::numeric, null::numeric, null::numeric, x.reason, m.partner_id, i.ref, x.kind, coalesce(x.partner_id is not null, false)
        from finance.invoice i
        left join finance.code_use u on u.invoice_id = i.id and u.code_id = code_row.id and u.deleted_at is null
        left join lateral finance.exclusion_of(i.id) x on x.id is not null
        left join lateral (select q.partner_id from finance.partner_match(i.id) q limit 1) m on true
        where (u.id is not null
               or (i.deleted_at is null and i.kind in ('transaction', 'standalone', 'billing') and i.code_key = code_row.value_key
                   and (code_row.valid_from is null or code_row.valid_from <= i.created_on)
                   and (code_row.valid_to is null or i.created_on <= code_row.valid_to)
                   and x.mode is distinct from 'hide'))
          and not exists (select 1 from sale s where (s.source = 'recorded' and s.id = i.id) or s.use_id = u.id
                          or (s.source = 'import' and s.number = i.ref))
          -- the same code, another holder's: a use says so, and the sale is on that holder's page
          and (u.id is not null or not exists (select 1 from every s where s.source = 'recorded' and s.id = i.id))
        union all
        -- the imported sale that carries it and that an exclusion keeps out
        select null, r.id, r.number, r.record_date, r.status_text, r.promo_discount_sar, 'invoice', r.direct_url, false,
               null, null, null, r.excluded_reason, r.partner_id, r.number, r.excluded_by, r.excluded_row_level
        from finance.import_unit r
        where r.excluded_by is not null and r.excluded_mode is distinct from 'hide' and r.fully_paid and not r.promo_pool
          and r.source_promo is not null and norm.code_key(r.source_promo) = code_row.value_key
          and (code_row.valid_from is null or code_row.valid_from <= r.record_date)
          and (code_row.valid_to is null or r.record_date <= code_row.valid_to)
          and not exists (select 1 from finance.invoice i where i.ref = r.number and i.deleted_at is null)
      ) l), '[]'::jsonb),
    'attributions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', a.id, 'partner_id', a.partner_id, 'partner_name', p.trade_name_en, 'partner_name_ar', p.trade_name_ar,
        'is_promo', a.is_promo)
        order by p.trade_name_en)
      from finance.code_attribution a
      join partner.partner p on p.id = a.partner_id
      where a.code_id = code_row.id and a.deleted_at is null), '[]'::jsonb))
  );
end
$function$;

CREATE OR REPLACE FUNCTION finance.codes_by_company()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
begin
  perform authz.require('codes', 'view');
  return coalesce((
    with every as materialized (
      select a.partner_id, s.* from (select s.code_id, s.source, s.id, s.unit_kind, s.revenue, s.cost, s.provisional, s.discount_sar
                                     from finance.code_sale s where s.code_id is not null) s
      join finance.code_attribution a on a.code_id = s.code_id
      where a.deleted_at is null and a.is_promo),
    sale as (
      -- a sale of two codes shown under one organisation is that organisation's once
      select distinct e.partner_id, e.source, e.id, e.unit_kind, e.revenue, e.cost, e.provisional from every e),
    money as (select s.partner_id, pg_catalog.sum(s.revenue) as total_collected,
                     -- as on the code's own page: a sale whose cost is not known yet has no profit
                     pg_catalog.sum(s.revenue - s.cost) filter (where not s.provisional) as total_profit
              from sale s group by s.partner_id),
    disc as (select o.partner_id, pg_catalog.sum(o.discount_sar) as total_discount
             from (select distinct e.partner_id, e.code_id, e.source, e.id, e.discount_sar from every e) o group by o.partner_id)
    select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.total_discount desc nulls last, r.partner_name)
    from (
      select a.partner_id, p.trade_name_en as partner_name, p.trade_name_ar as partner_name_ar,
             pg_catalog.count(distinct a.code_id)::int as codes,
             disc.total_discount, money.total_collected, money.total_profit
      from finance.code_attribution a
      join partner.partner p on p.id = a.partner_id
      left join money on money.partner_id = a.partner_id
      left join disc on disc.partner_id = a.partner_id
      where a.deleted_at is null and a.is_promo
      group by a.partner_id, p.trade_name_en, p.trade_name_ar, disc.total_discount, money.total_collected, money.total_profit
    ) r), '[]'::jsonb);
end
$function$;

CREATE OR REPLACE FUNCTION partner.company_summary(p_partner uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  me uuid := authz.me();
  finance_visible boolean;
  found boolean;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  select exists (select 1 from partner.partner p where p.id = p_partner and p.deleted_at is null) into found;
  if not found then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  -- The company page's own gate (partner.partner_get): a side at view on this company, not the blanket
  -- partners page level — the page opens for readers the blanket level refuses, and the money inside stays
  -- gated by finance_visible below.
  perform partner.require_level(p_partner, null, 'view');
  finance_visible := authz.level_of(me, 'finance') >= 'view';
  return (
  with mr as materialized (select m.* from finance.money_row m),
  fact as materialized (select f.* from finance.invoice_fact f)
  select pg_catalog.jsonb_build_object(
    'partner_id', p_partner,
    'finance_visible', finance_visible,
    'wallet', case when finance_visible then (
      select pg_catalog.jsonb_build_object(
        'topped_up', coalesce(sum(f.total_sar) filter (where f.kind = 'wallet_topup'), 0),
        'wallet_spent', coalesce(sum(f.wallet_sar) filter (where f.kind <> 'wallet_topup'), 0),
        'invoiced_total', coalesce(sum(f.total_sar) filter (where f.kind <> 'wallet_topup'), 0),
        -- The wallet's own balance: paid top-ups less the wallet part of paid invoices (the existing
        -- finance.partner_wallet meaning). All invoice totals are shown apart, never mixed into it.
        'balance', coalesce(sum(f.total_sar) filter (where f.kind = 'wallet_topup'), 0)
                   - coalesce(sum(f.wallet_sar) filter (where f.kind <> 'wallet_topup'), 0),
        -- No workspace table records a hold, so held — and available, which needs it — stay empty.
        'held', null,
        'available', null)
      from fact f where f.partner_id = p_partner and f.pay_state = 'paid') end,
    'finance', case when finance_visible then (
      select pg_catalog.jsonb_build_object(
        'units', pg_catalog.count(*) filter (where r.counted),
        'revenue', coalesce(sum(r.revenue) filter (where r.counted), 0),
        -- Missing cost stays empty, never 0: only approved (non-Provisional) cost is summed, and when
        -- every counted unit is still Provisional the sum is null. Profit needs cost, so it is empty too.
        'cost', sum(r.cost) filter (where r.counted and not r.provisional),
        'profit', case when sum(r.cost) filter (where r.counted and not r.provisional) is null then null
                        else coalesce(sum(r.revenue) filter (where r.counted), 0)
                             - sum(r.cost) filter (where r.counted and not r.provisional) end,
        'provisional_units', pg_catalog.count(*) filter (where r.counted and r.provisional),
        'provisional_revenue', coalesce(sum(r.revenue) filter (where r.counted and r.provisional), 0),
        -- Provisional, as two flags: cost still pending, and tax invoices still waiting to be issued
        -- (a counted unit whose invoice carries no DPIN yet). The row itself is kept either way.
        -- Fix23 (change #4): the old code answered each flag with its own correlated subquery that
        -- re-scanned money_row (and invoice_fact again for the waiting flags). The invoice_fact
        -- join is done once here, in the main FROM, and the flags are boolean aggregates over that
        -- single pass. bool_or over no counted rows is null, never false, so each flag is
        -- coalesced to false — the old exists(...) always returned true/false, and waiting_count
        -- was always a number (0 when empty), so the folded versions match on every input,
        -- including the empty case. f.id is not null keeps the old inner join's meaning: a
        -- snapshot-only unit whose invoice is gone did not count as waiting.
        'cost_pending',
        coalesce(pg_catalog.bool_or(r.provisional) filter (where r.counted), false),
        'waiting_for_issuing',
        coalesce(pg_catalog.bool_or(f.id is not null and f.dpin is null) filter (where r.counted), false),
        'waiting_count',
        pg_catalog.count(distinct r.invoice_id) filter (where r.counted and f.id is not null and f.dpin is null))
      from mr r
      left join fact f on f.id = r.invoice_id
      where r.partner_id = p_partner) end,
    'codes', case when finance_visible then coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'code', g.code, 'units', g.units, 'revenue', g.revenue, 'profit', g.profit)
               order by g.revenue desc)
      -- V820: the sales of the codes this organisation holds, by the one rule every screen reads
      from (select pg_catalog.min(s.code) as code, pg_catalog.count(*)::int as units,
                   pg_catalog.sum(s.revenue) as revenue, pg_catalog.sum(s.revenue - s.cost) filter (where not s.provisional) as profit
            from finance.code_sale s
            where s.holder_id = p_partner
            group by s.code_key) g), '[]'::jsonb) end,
    'tenders', case when finance_visible then coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', u.tender_id, 'number', u.number, 'title', u.title,
               'state', case when u.signed_on is null then 'applied' else 'signed' end,
               'signed_on', u.signed_on, 'client_id_named', u.client_identifier_id is not null,
               'tender_amount', u.signed_value,
               'invoiced', case when u.signed_on is not null then u.consumed end,
               'remaining', case when u.signed_on is not null then greatest(u.signed_value - u.consumed, 0) end,
               'units', case when u.signed_on is not null then u.units end,
               -- Approved cost on the tender's own client ID; empty while every unit is Provisional.
               -- Fix23 (change #5): computed ONCE per tender in the lateral below and reused for
               -- approved_cost, cost_pending and actual_profit. The old code evaluated the same SUM
               -- three times per tender row (once directly, twice inside actual_profit's CASE).
               'approved_cost', a.approved_cost,
               'cost_pending', a.cost_pending,
               'actual_profit', case when u.signed_on is null then null
                 when a.approved_cost is null then null
                 else u.consumed - a.approved_cost end,
               -- No expected-cost field exists on a tender, so expected profit is never guessed.
               'expected_cost', null,
               'expected_profit', null)
               order by u.signed_on desc nulls last, u.number)
      from finance.tender_use u
      left join lateral (
        select sum(r.cost) filter (where not r.provisional) as approved_cost,
               coalesce(pg_catalog.bool_or(r.provisional), false) as cost_pending
        from mr r
        join finance.invoice i on i.id = r.invoice_id
        join partner.identifier d on d.id = u.client_identifier_id
          and d.deleted_at is null and d.value_key = i.client_id_key
        where r.counted
      ) a on true
      where u.partner_id = p_partner), '[]'::jsonb) end)
  );
end
$function$;
