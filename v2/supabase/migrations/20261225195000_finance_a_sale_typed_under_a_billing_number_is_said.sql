-- V810: a sale recorded here under the number of a billing invoice counts beside the imported sales that invoice bills, and
-- Checks said "Agrees". It is named now: for certain when the transaction list links them, as one to look at when only the
-- file's own mark says so, also when the import held the billing invoice back because its number was recorded here first.
-- The riyals too much take the sales of one invoice as one copy. No figure changes; one column is added, empty for the
-- imports already confirmed.

alter table work.import_batch add column held_billing text[];
comment on column work.import_batch.held_billing is 'V810: numbers of the billing invoices this import held back because the number was stored elsewhere.';

create view finance.listed_billing with (security_invoker = true) as
select distinct r.partner_id, pg_catalog.upper(r.invoice_ref) as number, pg_catalog.upper(r.transaction_ref) as sale
from work.import_record r
where r.deleted_at is null and r.transaction_ref is not null and r.invoice_ref is not null
  and pg_catalog.upper(r.invoice_ref) <> pg_catalog.upper(r.transaction_ref);
comment on view finance.listed_billing is 'V810: the billing invoice the transaction list gives each sale, whatever the units of either say now.';
revoke all on finance.listed_billing from public;

-- What is one copy of a number is said with each row: a document under its own number, or the sales one invoice bills.
create or replace view finance.counts_twice with (security_invoker = true) as
with unit as materialized (
  select u.source, u.id, u.eff_partner_id as partner_id, u.day, u.revenue, u.frozen,
         pg_catalog.upper(u.transaction_ref) as txn, pg_catalog.upper(u.invoice_ref) as inv, pg_catalog.upper(u.number) as own
  from finance.counted_unit u
), pair as (
  select a.txn as number, a.source, a.id, b.source as other_source, b.id as other_id, null::uuid as billed
  from unit a join unit b on b.txn = a.txn and (b.source <> a.source or b.id <> a.id)
  union all
  select a.inv, a.source, a.id, b.source, b.id, null
  from unit a join unit b on b.inv = a.inv and (b.source <> a.source or b.id <> a.id)
    and (a.txn is null or b.txn is null or (a.txn <> b.txn and a.partner_id is distinct from b.partner_id))
  union all
  select coalesce(a.txn, a.inv), a.source, a.id, b.source, b.id, null
  from unit a join unit b on (a.txn is null and b.txn = a.inv) or (b.txn is null and b.inv = a.txn)
  union all
  -- a sale recorded here, or kept by a closed month, under the number of the invoice that bills other sales. The list
  -- says so for the numbers, so it holds for a sale a closed month kept and for one recorded here in its place.
  select l.number, x.source, x.id, x.other_source, x.other_id, x.billed
  from finance.listed_billing l
  join unit c on c.own = l.number and (c.source = 'recorded' or (c.frozen and c.txn is null))
  join unit s on s.own = l.sale and (s.source <> c.source or s.id <> c.id)
  cross join lateral (values (c.source, c.id, s.source, s.id, null::uuid), (s.source, s.id, c.source, c.id, l.partner_id))
    x(source, id, other_source, other_id, billed)
)
select p.number, p.source, p.id, a.partner_id, a.day, a.revenue, p.other_source, p.other_id, b.partner_id as other_partner_id,
       case when a.own = p.number then a.id::text else 'sales ' || coalesce(p.billed, a.partner_id)::text end as copy
from pair p
join unit a on a.source = p.source and a.id = p.id
join unit b on b.source = p.other_source and b.id = p.other_id;

create or replace function finance.reconciliation(p_from date, p_to date)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
 set jit = off
as $$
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
$$;

-- ================================================================ the import
create or replace function work.import_apply(p_batch uuid, p_rows jsonb, p_held jsonb default '[]'::jsonb, p_decisions jsonb default '{}'::jsonb)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
  batch work.import_batch;
  r jsonb;
  s jsonb;
  settled jsonb;
  out_rows jsonb;
  passed jsonb[] := '{}';
  held jsonb := coalesce(p_held, '[]'::jsonb);
  answer jsonb;
  added int := 0;
  repeated int := 0;
  kept jsonb := '[]'::jsonb;
  elsewhere jsonb;
  taken jsonb;
begin
  if p_batch is not null and p_rows is not null and pg_catalog.jsonb_typeof(p_rows) = 'array' then
    select * into batch from work.import_batch where id = p_batch and deleted_at is null;
  end if;
  -- anything the old statement refuses, it refuses in its own words
  if batch.id is null or batch.status <> 'draft' then
    return work.import_apply_core(p_batch, p_rows, p_held, p_decisions);
  end if;
  -- one import is confirmed at a time, so two of them can never store one invoice under two organisations (V542)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('work.import_apply', 0));
  -- the whole of one Confirm is one change, so its Undo takes all of it back
  perform audit.begin('ui', 'import.confirmed', pg_catalog.jsonb_build_object('batch', p_batch));
  elsewhere := work.import_elsewhere(batch.partner_id, p_rows);
  settled := work.expense_settle(batch.partner_id,
    coalesce((select pg_catalog.jsonb_agg(x) from pg_catalog.jsonb_array_elements(p_rows) x where x ->> 'kind' = 'expense'), '[]'::jsonb));
  for r in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    select x into taken from pg_catalog.jsonb_array_elements(elsewhere) x where x -> 'row_no' = r -> 'row_no' limit 1;
    if taken is not null and r ->> 'kind' <> 'promo' and not coalesce((r ->> 'only_stored')::boolean, false) then
      held := held || (pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int, 'reason',
        case when taken ->> 'newer_status' is not null
             then pg_catalog.format('A newer file already said %s: not counted', taken ->> 'newer_status')
             when taken ->> 'partner_id' is null
             then 'Already recorded with no organisation yet: held, so it is not counted twice'
             else pg_catalog.format('Already stored under %s: held, so it is not counted twice', taken ->> 'name_en') end)
        || case when r ->> 'kind' = 'invoice' and (r ->> 'billing')::boolean and taken ->> 'newer_status' is null
                then pg_catalog.jsonb_build_object('billing_number', r ->> 'invoice_ref') else '{}'::jsonb end);
      continue;
    end if;
    if r ->> 'kind' = 'expense' then
      select x into s from pg_catalog.jsonb_array_elements(settled) x
        where x -> 'row_no' = r -> 'row_no'
          and x ->> 'transaction_ref' = pg_catalog.btrim(coalesce(r ->> 'transaction_ref', ''))
        limit 1;
      if s is not null and (s ->> 'held')::boolean then
        held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int,
          'reason', 'An expense is keyed to a transaction number, never to a tax invoice number: held for a person');
        continue;
      end if;
      if s is not null and s ? 'keys' and (s ->> 'cost') is not null then
        r := pg_catalog.jsonb_set(r, '{cost}', s -> 'cost');
        kept := kept || s;
        added := added + (s ->> 'added')::int;
        repeated := repeated + (s ->> 'repeated')::int;
      end if;
    end if;
    passed := pg_catalog.array_append(passed, r);
  end loop;
  out_rows := pg_catalog.to_jsonb(passed);
  -- an invoice that does not count and was never stored leaves its number, status and time behind, so an older file read
  -- later does not bring it in as paid (V546)
  update work.import_batch b set refused = w.refused
  from (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', pg_catalog.upper(pg_catalog.btrim(x ->> 'invoice_ref')),
                 'status', x ->> 'status_text', 'status_at', x ->> 'status_at')) as refused
        from pg_catalog.jsonb_array_elements(out_rows) x
        where x ->> 'kind' = 'invoice' and coalesce((x ->> 'only_stored')::boolean, false)
          and nullif(x ->> 'status_at', '') is not null and nullif(pg_catalog.btrim(x ->> 'invoice_ref'), '') is not null
          and not exists (select 1 from work.import_record r where r.partner_id = batch.partner_id and r.deleted_at is null
                          and r.kind <> 'promo' and r.invoice_ref = pg_catalog.btrim(x ->> 'invoice_ref'))) w
  where b.id = p_batch and w.refused is not null;
  -- a billing invoice held back leaves its number, so Checks can name the sale recorded here under it (V810)
  update work.import_batch b set held_billing = h.numbers
  from (select pg_catalog.array_agg(distinct pg_catalog.upper(pg_catalog.btrim(x ->> 'billing_number'))) as numbers
        from pg_catalog.jsonb_array_elements(held) x
        where nullif(pg_catalog.btrim(x ->> 'billing_number'), '') is not null and pg_catalog.length(x ->> 'billing_number') <= 60) h
  where b.id = p_batch and h.numbers is not null;
  answer := work.import_apply_core(p_batch, out_rows, held, p_decisions);
  -- a transaction whose own row says cancelled counts nothing even when that row was never stored: it is stored now, with
  -- its status and no amount, whichever of the two files came first (V543, V549)
  insert into work.import_record (partner_id, batch_id, kind, invoice_ref, status_text, status_at, direct_ref,
    missing_transaction, cost_pending, needs_linking, created_by)
  select distinct on (t.transaction_ref) batch.partner_id, batch.id, 'invoice', t.transaction_ref, f ->> 'status',
         (f ->> 'status_at')::timestamptz, t.transaction_ref, false, true, false, me
  from work.import_batch b
  cross join lateral pg_catalog.jsonb_array_elements(b.refused) f
  join work.import_record t on t.partner_id = batch.partner_id and t.deleted_at is null and t.kind = 'transaction'
    and pg_catalog.upper(t.transaction_ref) = f ->> 'number'
  where b.partner_id = batch.partner_id and b.deleted_at is null and b.status = 'confirmed' and b.refused is not null
    and coalesce(norm.fold(f ->> 'status'), '') in ('cancelled', 'canceled', 'void', 'voided')
    and not exists (select 1 from work.import_record r where r.partner_id = batch.partner_id and r.deleted_at is null
                    and r.kind <> 'promo' and r.transaction_ref is null and r.invoice_ref = t.transaction_ref)
  order by t.transaction_ref, (f ->> 'status_at')::timestamptz desc;
  -- the file's own mark of a billing invoice goes with the row; an older file does not change it (D21)
  update work.import_record x set billing = f.billing, updated_at = now(), updated_by = me, version = x.version + 1
  from (select distinct on (e ->> 'invoice_ref') pg_catalog.btrim(e ->> 'invoice_ref') as inv, (e ->> 'billing')::boolean as billing,
               nullif(e ->> 'status_at', '')::timestamptz as stamp
        from pg_catalog.jsonb_array_elements(out_rows) e
        where e ->> 'kind' = 'invoice' and e ->> 'billing' is not null
        order by e ->> 'invoice_ref', nullif(e ->> 'status_at', '')::timestamptz desc nulls last) f
  where x.partner_id = batch.partner_id and x.deleted_at is null and x.kind = 'invoice' and x.transaction_ref is null
    and x.invoice_ref = f.inv and x.billing is distinct from f.billing and not work.status_older(f.stamp, x.status_at);
  perform work.import_details(p_batch, batch.partner_id, out_rows, kept);
  if pg_catalog.jsonb_array_length(kept) > 0 then
    perform audit.begin('ui', 'import.expense_keys', pg_catalog.jsonb_build_object('count', added));
    update work.import_record x
      set expense_keys = array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys')),
          updated_at = now(), updated_by = me, version = x.version + 1
      from (select value as s from pg_catalog.jsonb_array_elements(kept)) k
      where x.partner_id = batch.partner_id and x.deleted_at is null and x.transaction_ref = k.s ->> 'transaction_ref'
        and x.expense_keys is distinct from array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys'));
    perform audit.end();
  end if;
  perform audit.end();
  return answer || pg_catalog.jsonb_build_object('expense_lines',
    pg_catalog.jsonb_build_object('added', added, 'repeated', repeated));
end
$$;
