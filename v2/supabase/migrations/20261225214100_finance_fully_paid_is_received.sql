-- An invoice typed here as Fully Paid counts as received, as an imported one does, and Checks names the one whose typed
-- receipts add up to less (V857). The Ledger filtered by a discount code lists the sales a use of it was recorded on, as the
-- code's own page counts them (V820). No revenue, cost or profit moves. Two functions, no table.

create or replace function finance.ledger_calc(p_rows finance.money_row[], p_from date, p_to date, p_partner uuid, p_client_id text, p_kind text, p_code text, p_project text)
 returns jsonb
language plpgsql
 stable
 set search_path = ''
 set jit = off
as $$
declare
  client_key text := case when pg_catalog.btrim(coalesce(p_client_id, '')) = '' then null
                          else norm.digits_key(p_client_id, true) end;
  wanted_code text := case when pg_catalog.btrim(coalesce(p_code, '')) = '' then null
                         else norm.code_key(p_code) end;
  -- p_project is reserved (see the header): read so the argument is part of the call, matched by nothing yet.
  project_filter text := case when pg_catalog.btrim(coalesce(p_project, '')) = '' then null else p_project end;
begin
  return (
    with rec as (
      select invoice_id, coalesce(sum(amount_sar), 0) as received
      from finance.receipt where deleted_at is null group by invoice_id
    ),
    -- Every revenue unit in the period, before the company filter: the company dropdown lists these, so picking
    -- a company never empties its own list. Counted is the fully-paid gate now (part b); the duplicate gated
    -- test that used to live here is gone.
    base as (
      select r.invoice_id, r.unit_kind, r.ref, r.partner_id, r.created_on, r.month_on, r.revenue,
             i.kind as invoice_kind, i.total_sar, i.figure_state,
             norm.fold(i.status_raw) as status_word, sm.maps_to as status_maps_to,
             bl.billing_invoice_id, bi.ref as billing_ref, bi.total_sar as billing_total,
             norm.fold(bi.status_raw) as billing_word, bsm.maps_to as billing_maps_to,
             coalesce(ti.dpin, tbi.dpin) as dpin,
             coalesce(ur.received, 0) as unit_received, coalesce(br.received, 0) as bill_received,
             c.cost_sar, c.approved_count, c.cost_basis, c.cost_status,
             -- a closed month's cost is the one it was closed with (V540); an expense approved later is a late change
             mc.month is not null as closed, r.cost as closed_cost, r.provisional as closed_provisional
      from pg_catalog.unnest(p_rows) r
      join finance.invoice i on i.id = r.invoice_id
      left join finance.status_map sm on sm.id = i.status_id
      left join finance.billing_link bl on bl.transaction_invoice_id = r.invoice_id and bl.deleted_at is null
      left join finance.invoice bi on bi.id = bl.billing_invoice_id
      left join finance.status_map bsm on bsm.id = bi.status_id
      left join finance.tax_invoice ti on ti.parent_invoice_id = r.invoice_id and ti.deleted_at is null
      left join finance.tax_invoice tbi on tbi.parent_invoice_id = bl.billing_invoice_id and tbi.deleted_at is null
      left join rec ur on ur.invoice_id = r.invoice_id
      left join rec br on br.invoice_id = bl.billing_invoice_id
      left join finance.invoice_cost c on c.id = r.invoice_id
      left join finance.month_close mc on mc.month = r.month_on and mc.deleted_at is null
      where r.excluded_by is null
        and r.counted
        and r.created_on between p_from and p_to
        and (client_key is null or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = r.partner_id))
        and (wanted_code is null or i.code_key = wanted_code
             -- or a use of the code was recorded on it by hand (V820, V857)
             or exists (select 1 from finance.code_use x join partner.identifier d on d.id = x.code_id and d.deleted_at is null
                        where x.invoice_id = i.id and x.deleted_at is null and d.kind = 'discount_code' and d.value_key = wanted_code))
        and (p_kind is null
             or (p_kind = 'transaction' and r.unit_kind = 'transaction')
             or (p_kind = 'standalone' and r.unit_kind = 'standalone')
             or (p_kind = 'billing' and (bl.billing_invoice_id is not null or r.unit_kind = 'monthly_fee')))
        -- credit_note and wallet_topup are never revenue units, so they honestly answer no rows.
    ),
    -- The cost a row carries: a monthly fee and a no-supplier-cost unit carry 0; a provisional unit carries
    -- nothing (empty, never its approved-so-far cost — part c, rulebook §16); otherwise its approved cost.
    gated as (
      select b.*,
             case when b.closed then case when not b.closed_provisional then b.closed_cost end
                  when b.unit_kind = 'monthly_fee' then 0
                  when b.cost_basis = 'no_supplier_cost' then 0
                  when b.cost_status = 'provisional' then null
                  when coalesce(b.approved_count, 0) > 0 then b.cost_sar end as cost_out
      from base b
    ),
    -- The filtered view: the company filter applies here, after the dropdown's list was taken from `gated`.
    rows as (
      select g.*,
             case when g.unit_kind in ('transaction', 'standalone') then g.ref end as transaction_number,
             case when g.billing_invoice_id is not null then g.billing_ref
                  when g.unit_kind in ('standalone', 'monthly_fee') then g.ref end as invoice_number,
             -- A monthly fee's money_row id IS its monthly invoice, so it collects onto itself, not onto null.
             case when g.unit_kind = 'monthly_fee' then g.invoice_id
                  when g.billing_invoice_id is not null then g.billing_invoice_id
                  else g.invoice_id end as collectable_id,
             case when g.unit_kind = 'monthly_fee' then g.ref
                  when g.billing_invoice_id is not null then g.billing_ref
                  when g.unit_kind = 'standalone' then g.ref end as collectable_ref,
             case when g.unit_kind = 'monthly_fee' then 'billing'
                  when g.billing_invoice_id is not null then 'billing'
                  else g.unit_kind end as collectable_kind,
             case when g.unit_kind = 'monthly_fee' then g.total_sar
                  when g.billing_invoice_id is not null then g.billing_total else g.total_sar end as collectable_total,
             case when g.unit_kind = 'monthly_fee' then g.unit_received
                  when g.billing_invoice_id is not null then g.bill_received else g.unit_received end as collectable_received,
             -- fully paid is received, whatever receipts are typed (V857): as for an imported invoice, and as Owed says
             coalesce(case when g.unit_kind <> 'monthly_fee' and g.billing_invoice_id is not null then g.billing_maps_to
                           else g.status_maps_to end, '') = 'paid' as collectable_paid,
             (select array_agg(f) from unnest(array[
                case when g.billing_invoice_id is null and g.unit_kind = 'transaction'
                     then 'no_invoice_yet' end,
                case when g.unit_kind = 'monthly_fee' then 'monthly_fee' end,
                case when g.unit_kind <> 'monthly_fee' and g.cost_basis <> 'no_supplier_cost'
                          and case when g.closed then g.closed_provisional else coalesce(g.approved_count, 0) = 0 end
                     then 'cost_pending' end,
                case when g.dpin is null then 'waiting_for_issuing' end
              ]) f where f is not null) as flags
      from gated g
      where p_partner is null or g.partner_id = p_partner
    ),
    -- One row per invoice that owns a listed unit: its total, what arrived, what is left. Receipts sit on the
    -- monthly invoice, so a gathered transaction's received and remaining live here, not on its own row.
    invoices as (
      select collectable_id as invoice_id, collectable_ref as invoice_number, collectable_kind as kind,
             partner_id, min(collectable_total) as total_sar, case when bool_and(collectable_paid) then greatest(min(collectable_total), min(collectable_received))
                                                               else min(collectable_received) end as received_sar,
             min(collectable_total) - case when bool_and(collectable_paid) then greatest(min(collectable_total), min(collectable_received))
                                           else min(collectable_received) end as remaining_sar,
             min(dpin) as dpin,
             coalesce(array_agg(transaction_number) filter (where transaction_number is not null), '{}') as transactions
      from rows
      where collectable_id is not null
      group by collectable_id, collectable_ref, collectable_kind, partner_id
    ),
    companies as (
      select partner_id, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             count(*)::int as units
      from gated g left join partner.partner p on p.id = g.partner_id
      group by partner_id, p.number, p.trade_name_en, p.trade_name_ar
    ),
    -- By company, kept as two plain aggregates joined together: received and remaining come from the invoices,
    -- revenue, cost and profit from the unit rows, so a gathered transaction's receipts are never counted twice.
    by_inv as (
      select partner_id, sum(received_sar) as received, sum(remaining_sar) as remaining
      from invoices group by partner_id
    ),
    by_row as (
      select partner_id, count(*)::int as units, coalesce(sum(revenue), 0) as revenue,
             coalesce(sum(cost_out) filter (where cost_out is not null), 0) as cost,
             coalesce(sum(revenue - cost_out) filter (where cost_out is not null), 0) as profit,
             count(*) filter (where cost_out is null)::int as without_cost
      from rows group by partner_id
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'partner', p_partner, 'client_id', p_client_id, 'kind', p_kind, 'code', p_code,
      'project', project_filter,
      'totals', pg_catalog.jsonb_build_object(
        'units', (select pg_catalog.count(*) from rows),
        'revenue', (select coalesce(sum(revenue), 0) from rows),
        'cost', (select coalesce(sum(cost_out), 0) from rows where cost_out is not null),
        'profit', (select coalesce(sum(revenue - cost_out), 0) from rows where cost_out is not null),
        'without_cost', (select pg_catalog.count(*) from rows where cost_out is null),
        'received', (select coalesce(sum(received_sar), 0) from invoices),
        'remaining', (select coalesce(sum(remaining_sar), 0) from invoices)),
      'companies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.trade_name_en nulls last)
                             from companies c), '[]'::jsonb),
      'by_company', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'partner_id', coalesce(r.partner_id, v.partner_id), 'units', coalesce(r.units, 0),
          'revenue', coalesce(r.revenue, 0), 'cost', coalesce(r.cost, 0), 'profit', coalesce(r.profit, 0),
          'without_cost', coalesce(r.without_cost, 0),
          'received', coalesce(v.received, 0), 'remaining', coalesce(v.remaining, 0))
          order by coalesce(r.partner_id, v.partner_id) nulls last)
        from by_row r full join by_inv v on coalesce(v.partner_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r.partner_id, '00000000-0000-0000-0000-000000000000'::uuid)), '[]'::jsonb),
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.invoice_number nulls last)
                            from invoices v), '[]'::jsonb),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'invoice_id', invoice_id, 'unit_kind', unit_kind, 'transaction_number', transaction_number,
          'invoice_number', invoice_number, 'partner_id', partner_id, 'created_on', created_on,
          'revenue', revenue, 'cost', cost_out,
          'profit', case when cost_out is null then null else revenue - cost_out end,
          'dpin', dpin, 'flags', coalesce(pg_catalog.to_jsonb(flags), '[]'::jsonb))
          order by created_on desc, transaction_number nulls last)
        from (select * from rows order by created_on desc, transaction_number nulls last limit 1000) capped),
        '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 1000 from rows)
    )
  );
end
$$;

CREATE OR REPLACE FUNCTION finance.reconciliation(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  ov jsonb;
  ul jsonb;
  gaps jsonb := '[]'::jsonb;
  fig text;
  a numeric;
  b numeric;
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  ov := finance.period_figures(p_from, p_to);
  ul := finance.unified_ledger_core(p_from, p_to, null, null, null, null, null);
  -- 1. the two sides, figure by figure (an empty cost is no cost: it agrees with 0)
  foreach fig in array array['units', 'revenue', 'cost', 'profit'] loop
    a := coalesce((ov ->> fig)::numeric, 0);
    b := coalesce((ul -> 'totals' ->> fig)::numeric, 0);
    if a <> b then
      gaps := gaps || pg_catalog.jsonb_build_object('kind', 'sides', 'figure', fig, 'left', a, 'right', b,
        'difference', a - b, 'failing', fig = 'units' or pg_catalog.abs(a - b) >= 1);
    end if;
  end loop;
  -- 2. a counted row whose profit is not its revenue less its cost
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'row_profit', 'number', r ->> 'number',
             'source', r ->> 'source', 'partner_id', r ->> 'partner_id',
             'left', (r ->> 'profit')::numeric, 'right', (r ->> 'revenue')::numeric - (r ->> 'cost')::numeric,
             'difference', (r ->> 'profit')::numeric - ((r ->> 'revenue')::numeric - (r ->> 'cost')::numeric),
             'failing', pg_catalog.abs((r ->> 'profit')::numeric - ((r ->> 'revenue')::numeric - (r ->> 'cost')::numeric)) >= 1)
           order by r ->> 'number')
    from pg_catalog.jsonb_array_elements(ul -> 'rows') r
    where coalesce((r ->> 'counted')::boolean, true)
      and (r ->> 'revenue') is not null and (r ->> 'cost') is not null and (r ->> 'profit') is not null
      and (r ->> 'profit')::numeric <> (r ->> 'revenue')::numeric - (r ->> 'cost')::numeric), '[]'::jsonb);
  -- 3. an imported row whose cost is not the sum of its own expense lines
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'cost_lines', 'number', u.number, 'source', 'import',
             'partner_id', u.partner_id, 'left', u.cost_sar, 'right', k.lines,
             'difference', coalesce(u.cost_sar, 0) - k.lines,
             'failing', pg_catalog.abs(coalesce(u.cost_sar, 0) - k.lines) >= 1) order by u.number)
    from finance.import_unit u
    -- the lines sit on the row itself, or on the expenses of a sale the transaction list has not brought yet
    join work.import_record c on c.id = u.id or (u.transaction_ref is null and c.kind = 'expense' and c.deleted_at is null
                                                 and c.partner_id = u.partner_id and c.transaction_ref = u.invoice_ref)
    join lateral (select pg_catalog.sum(pg_catalog.split_part(x, '|', 1)::numeric) as lines
                  from pg_catalog.unnest(c.expense_keys) x) k on true
    -- a closed month's row keeps the cost it was closed with; its later expense lines are a late change, not a gap
    where not u.frozen and u.record_date between p_from and p_to and pg_catalog.cardinality(c.expense_keys) > 0
      and coalesce(u.cost_sar, 0) <> k.lines), '[]'::jsonb);
  -- 4. the organisations' lines add up to the Ledger's own total
  for fig in select pg_catalog.unnest(array['revenue', 'cost', 'profit']) loop
    a := coalesce((select pg_catalog.sum((c ->> fig)::numeric) from pg_catalog.jsonb_array_elements(ul -> 'by_company') c), 0);
    b := coalesce((ul -> 'totals' ->> fig)::numeric, 0);
    if a <> b then
      gaps := gaps || pg_catalog.jsonb_build_object('kind', 'organisations', 'figure', fig, 'left', a, 'right', b,
        'difference', a - b, 'failing', pg_catalog.abs(a - b) >= 1);
    end if;
  end loop;
  -- 5. a number that counts more than once, here or beside another day: every copy after the first is too much
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'counted_twice', 'number', d.number, 'source', d.source,
             'partner_id', d.partner_id, 'left', d.total, 'right', d.total - d.extra, 'difference', d.extra, 'failing', true)
           order by d.number)
    from (select w.number, (pg_catalog.array_agg(w.source order by w.source))[1] as source,
                 (pg_catalog.array_agg(w.partner_id order by w.day, w.copy))[1] as partner_id,
                 pg_catalog.sum(w.revenue) as total,
                 pg_catalog.sum(w.revenue) - (pg_catalog.array_agg(w.revenue order by w.day, w.copy))[1] as extra
          from (select u.number, u.copy, min(u.source) as source, (pg_catalog.array_agg(u.partner_id order by u.day, u.id))[1] as partner_id,
                       min(u.day) as day, pg_catalog.sum(u.revenue) as revenue, pg_catalog.bool_or(u.day between p_from and p_to) as here
                -- the sales one invoice bills are one copy of its number
                from (select distinct on (t.number, t.source, t.id) t.number, t.source, t.id, t.partner_id, t.day, t.revenue,
                             coalesce(t.copy, 'none') as copy
                      from finance.counts_twice t
                      order by t.number, t.source, t.id, t.other_source desc, t.other_id) u
                group by u.number, u.copy) w
          group by w.number having pg_catalog.bool_or(w.here)) d), '[]'::jsonb);
  -- 6. before the transaction list says which is which: an invoice that repeats, line by line, others of the organisation
  -- that add up to exactly its amount (or one of the same amount with no lines, when only one has its tax number) may be
  -- their billing invoice. It is said, for a person to look at, and nothing stops counting by it.
  gaps := gaps || coalesce((
    with billed as materialized (
      select m.bill, m.sale from finance.billing_sales() m
    ), counted as materialized (
      select c.source, c.id, pg_catalog.upper(c.number) as number, c.transaction_ref, c.partner_id, c.day, c.revenue, c.frozen
      from finance.counted_unit c
      -- read only when a number of a billing invoice can be a sale's too: recorded here, or kept by a closed month
      where exists (select 1 from work.import_batch b where b.deleted_at is null and b.held_billing is not null)
         or exists (select 1 from finance.month_close m where m.deleted_at is null and m.import_snapshot is not null)
         or exists (select 1 from work.import_record r join finance.invoice i on pg_catalog.upper(i.ref) = pg_catalog.upper(r.invoice_ref)
                    where r.deleted_at is null and r.billing and i.deleted_at is null)
    ), u as materialized (
      select i.id, i.partner_id, i.invoice_ref as number, i.record_date as day, i.amount_sar as amount, i.revenue_sar as revenue,
             nullif(pg_catalog.btrim(i.tax_no), '') is not null as taxed,
             nullif(pg_catalog.btrim(r.branch), '') is not null as branched,
             (select pg_catalog.array_agg(distinct coalesce(norm.fold(n.name), '') || '|' || n.amount_sar::text)
              from work.import_line n where n.partner_id = i.partner_id and n.number = i.invoice_ref and n.kind = 'item' and n.deleted_at is null) as lines
      from finance.import_unit i
      join work.import_record r on r.id = i.id
      where i.fully_paid and i.excluded_by is null and not i.promo_pool and i.transaction_ref is null and i.amount_sar > 0
        and i.record_date between p_from - 92 and p_to + 92
    ), pair as (
      select b.id, b.number, b.partner_id, b.amount, b.revenue, s.amount as part, s.revenue as part_revenue,
             b.day between p_from and p_to or s.day between p_from and p_to as here
      from u b
      join u s on s.partner_id is not distinct from b.partner_id and s.id <> b.id and s.amount <= b.amount
        and s.day between b.day - 92 and b.day + 31
        -- a row with a sale branch is a sale, and a sale a marked billing invoice bills is billed already
        and not b.branched and not exists (select 1 from billed where billed.sale = s.id)
      where case when b.lines is not null and s.lines is not null
                 then s.lines <@ b.lines
                      and (s.amount < b.amount or (not b.taxed, s.day, s.number) < (not s.taxed, b.day, b.number))
                 else s.amount = b.amount and b.taxed and not s.taxed end
    ), found as (
      select p.number, p.partner_id, min(p.revenue) as revenue, pg_catalog.bool_or(p.here) as here,
             case when pg_catalog.sum(p.part) = min(p.amount) then pg_catalog.sum(p.part_revenue)
                  else pg_catalog.max(p.part_revenue) filter (where p.part = p.amount) end as extra
      from pair p group by p.id, p.number, p.partner_id
      union all
      -- a sale recorded here, or kept by a closed month, under the number of a billing invoice the file marks, whose sales
      -- are found and count
      select c.number, c.partner_id, pg_catalog.sum(o.revenue), pg_catalog.bool_or(o.day between p_from and p_to) or c.day between p_from and p_to, c.revenue
      from counted c
      join work.import_record r on r.deleted_at is null and r.billing and r.transaction_ref is null and pg_catalog.upper(r.invoice_ref) = c.number
      join billed on billed.bill = r.id
      join work.import_record i on i.id = billed.sale
      join counted o on o.number = pg_catalog.upper(coalesce(i.transaction_ref, i.invoice_ref)) and (o.source <> c.source or o.id <> c.id)
      where c.source = 'recorded' or (c.frozen and c.transaction_ref is null)
      group by c.source, c.id, c.number, c.partner_id, c.day, c.revenue
      union all
      -- or under one the import held back, because its number was recorded here first: which sales it bills is not known
      select c.number, c.partner_id, 0, true, c.revenue
      from counted c
      where c.source = 'recorded' and c.day between p_from and p_to
        and exists (select 1 from work.import_batch b where b.deleted_at is null and b.status = 'confirmed' and c.number = any (b.held_billing))
        and not exists (select 1 from work.import_record r where r.deleted_at is null and pg_catalog.upper(r.invoice_ref) = c.number)
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'maybe_twice', 'number', f.number, 'source', 'import',
             'partner_id', f.partner_id, 'left', f.revenue + f.extra, 'right', f.revenue, 'difference', f.extra, 'failing', false)
           order by f.number)
    from found f where f.here and f.extra is not null), '[]'::jsonb);
  -- a number said to count twice is not said again as one that may
  select coalesce(pg_catalog.jsonb_agg(g.e order by g.o), '[]'::jsonb) into gaps
  from pg_catalog.jsonb_array_elements(gaps) with ordinality g(e, o)
  where g.e ->> 'kind' <> 'maybe_twice'
     or not exists (select 1 from pg_catalog.jsonb_array_elements(gaps) t
                    where t ->> 'kind' = 'counted_twice' and pg_catalog.upper(t ->> 'number') = pg_catalog.upper(g.e ->> 'number'));
  -- 7. an invoice typed here as fully paid whose receipts, typed too, add up to less: it counts as received, and the
  -- difference is said for a person to look at (V857). One with no receipt typed has nothing to compare.
  gaps := gaps || coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', 'receipts_short', 'number', f.ref, 'source', 'manual',
             'partner_id', f.partner_id, 'left', f.total_sar, 'right', k.received, 'difference', f.total_sar - k.received,
             'failing', false) order by f.ref)
    from finance.invoice_fact f
    join finance.invoice i on i.id = f.id
    join (select x.invoice_id, pg_catalog.sum(x.amount_sar) as received from finance.receipt x
          where x.deleted_at is null group by x.invoice_id) k on k.invoice_id = f.id
    where f.pay_state = 'paid' and k.received < f.total_sar and i.created_on between p_from and p_to), '[]'::jsonb);
  return pg_catalog.jsonb_build_object(
    'from', p_from, 'to', p_to,
    'overview', pg_catalog.jsonb_build_object('units', (ov ->> 'units')::int, 'revenue', (ov ->> 'revenue')::numeric,
      'cost', (ov ->> 'cost')::numeric, 'profit', (ov ->> 'profit')::numeric),
    'ledger', pg_catalog.jsonb_build_object('units', (ul -> 'totals' ->> 'units')::int,
      'revenue', (ul -> 'totals' ->> 'revenue')::numeric, 'cost', (ul -> 'totals' ->> 'cost')::numeric,
      'profit', (ul -> 'totals' ->> 'profit')::numeric),
    'gaps', gaps,
    'agrees', pg_catalog.jsonb_array_length(gaps) = 0,
    'failing', (select pg_catalog.count(*)::int from pg_catalog.jsonb_array_elements(gaps) g where (g ->> 'failing')::boolean),
    'rows_truncated', coalesce((ul ->> 'truncated')::boolean, false));
end
$function$;
