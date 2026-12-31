-- V835, V836: money of the imported files that stands in no figure is listed in Checks, with why: what an invoice adds to
-- the sales the transaction list gives it, and an imported expense whose sale is recorded here, where only what is recorded
-- here counts. Expenses that nothing in the file tells apart are listed too (V834). No figure changes.
-- The self-check says a number once: counted twice, or one to look at, never both.

alter table work.import_record add column invoice_total_sar numeric(19, 2);
comment on column work.import_record.invoice_total_sar is 'V835: on a sale of the transaction list, what the invoice that bills it came to in the invoice export.';

CREATE OR REPLACE FUNCTION work.import_apply(p_batch uuid, p_rows jsonb, p_held jsonb DEFAULT '[]'::jsonb, p_decisions jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  totals jsonb;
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
  -- the list turns an invoice's row into its first sale, and with it goes what the invoice came to: kept on its sales (V835)
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('inv', x.inv, 'total', x.total, 'at', x.at)) into totals
  from (select distinct on (t.inv) t.inv, t.total, t.at
        from (select pg_catalog.btrim(e ->> 'invoice_ref') as inv, (e ->> 'amount')::numeric as total,
                     nullif(e ->> 'status_at', '')::timestamptz as at, true as fresh
              from pg_catalog.jsonb_array_elements(out_rows) e
              where e ->> 'kind' = 'invoice' and (e ->> 'amount') is not null and nullif(pg_catalog.btrim(e ->> 'invoice_ref'), '') is not null
              union all
              select r.invoice_ref, r.amount_sar, r.status_at, false
              from work.import_record r
              where r.partner_id = batch.partner_id and r.deleted_at is null and r.kind = 'invoice' and r.transaction_ref is null
                and r.amount_sar is not null
                and r.invoice_ref in (select pg_catalog.btrim(e ->> 'invoice_ref') from pg_catalog.jsonb_array_elements(out_rows) e
                                      where e ->> 'kind' = 'transaction')) t
        order by t.inv, t.fresh desc, t.at desc nulls last) x;
  answer := work.import_apply_core(p_batch, out_rows, held, p_decisions);
  update work.import_record x set invoice_total_sar = f.total, updated_at = now(), updated_by = me, version = x.version + 1
  from pg_catalog.jsonb_to_recordset(totals) f(inv text, total numeric(19, 2), at timestamptz)
  where x.partner_id = batch.partner_id and x.deleted_at is null and x.invoice_ref = f.inv and x.transaction_ref <> x.invoice_ref
    and x.invoice_total_sar is distinct from f.total
    and (x.invoice_total_sar is null or not work.status_older(f.at, x.status_at));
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
$function$;

CREATE OR REPLACE FUNCTION finance.held_rows(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with manual as (
      select 'manual'::text as source, m.ref as number, m.unit_kind, m.partner_id, m.created_on,
             m.revenue as amount, m.counted, i.client_id_key
      from finance.money_row m
      join finance.invoice i on i.id = m.invoice_id
      where m.created_on between p_from and p_to and m.excluded_by is null
        and coalesce(m.pay_state, '') not in ('cancelled', 'void')
    ),
    imported as (
      select 'import'::text as source, u.number, u.mapped_kind as unit_kind, u.partner_id, u.record_date as created_on,
             coalesce(u.revenue_sar, u.amount_sar) as amount, u.fully_paid as counted
      from finance.import_unit u
      where u.record_date between p_from and p_to and u.excluded_by is null
        and coalesce(norm.fold(u.status_text), '') not in ('cancelled', 'canceled', 'void', 'voided')
        -- the same document recorded here is listed once, as the row recorded here (L18)
        and not exists (select 1 from manual x where x.partner_id is not distinct from u.partner_id
                        and x.unit_kind = u.mapped_kind and norm.fold(x.number) = norm.fold(u.number))
    ),
    every as (
      select source, number, unit_kind, partner_id, created_on, amount, counted from manual
      union all
      select source, number, unit_kind, partner_id, created_on, amount, counted from imported
    ),
    cancelled as materialized (
      select distinct m.ref as number, pg_catalog.upper(m.ref) as own, m.partner_id from finance.money_row m
      where m.excluded_by is null and m.pay_state in ('cancelled', 'void')
    ),
    sold as materialized (
      select c.number, pg_catalog.upper(c.number) as own, c.unit_kind, c.partner_id, c.day, c.revenue
      from finance.counted_unit c where c.source = 'import' and exists (select 1 from cancelled)
    ),
    typed as materialized (
      select m.ref, m.unit_kind, m.partner_id, m.cost from finance.money_row m where m.counted
    ),
    held as (
      select 'no_organisation'::text as reason, e.* from every e where e.partner_id is null
      union all
      select 'no_client_id', m.source, m.number, m.unit_kind, m.partner_id, m.created_on, m.amount, m.counted
      from manual m where m.partner_id is not null and m.client_id_key is null
      union all
      select 'no_client_id', u.* from imported u
      where not exists (select 1 from partner.identifier d where d.partner_id = u.partner_id and d.deleted_at is null
                        and d.kind = 'payments_client_id')
      union all
      select 'same_number', e.* from every e
      where e.number is not null and exists (
        select 1 from every o where norm.fold(o.number) = norm.fold(e.number)
          and (o.partner_id is distinct from e.partner_id or o.unit_kind is distinct from e.unit_kind))
      -- an approved expense that is in no figure, and why: its sale is in no file yet, or is not paid, or it is
      -- keyed to a billing invoice
      union all
      select case when k.bills then 'cost_billing' else 'cost_no_sale' end, 'import', x.transaction_ref, 'expense', x.partner_id, x.on_day, x.cost_sar, false
      from (select r.*, coalesce(r.record_date, (r.created_at at time zone 'Asia/Riyadh')::date) as on_day
            from work.import_record r where r.deleted_at is null and r.kind = 'expense') x
      cross join lateral (
        -- keyed to a billing invoice, marked by its file or named by the list: that is no sale and takes no cost
        select exists (select 1 from work.import_record s
                       where s.deleted_at is null and s.partner_id = x.partner_id and s.invoice_ref = x.transaction_ref
                         and (s.transaction_ref is not null or (s.kind = 'invoice' and s.billing))) as bills,
               exists (select 1 from work.import_record s
                       where s.deleted_at is null and s.partner_id = x.partner_id and s.kind = 'invoice'
                         and s.transaction_ref is null and s.invoice_ref = x.transaction_ref) as here) k
      where x.on_day between p_from and p_to and coalesce(x.cost_sar, 0) <> 0 and (k.bills or not k.here)
        and not exists (select 1 from typed t where t.partner_id = x.partner_id and t.ref = x.transaction_ref)
      -- its sale is recorded here, and only what is recorded here counts: listed while the two costs are not one amount
      union all
      select 'cost_typed_here', 'import', c.number, c.unit_kind, c.partner_id, c.day, c.cost, false
      from (select u.number, u.mapped_kind as unit_kind, u.partner_id, u.record_date as day, u.cost_sar as cost
            from finance.import_unit u
            where u.fully_paid and u.excluded_by is null and not u.frozen and not u.promo_pool
            union all
            select x.transaction_ref, null, x.partner_id, coalesce(x.record_date, (x.created_at at time zone 'Asia/Riyadh')::date), x.cost_sar
            from work.import_record x
            where x.deleted_at is null and x.kind = 'expense'
              and not exists (select 1 from work.import_record s where s.deleted_at is null and s.partner_id = x.partner_id
                              and s.invoice_ref = x.transaction_ref)) c
      join lateral (select t.cost from typed t where t.partner_id = c.partner_id and t.ref = c.number
                      and (c.unit_kind is null or t.unit_kind = c.unit_kind) limit 1) t on true
      where c.day between p_from and p_to and coalesce(c.cost, 0) <> 0 and c.cost <> coalesce(t.cost, 0)
      -- expenses equal to a counted one that nothing in the file tells apart (V834)
      union all
      select 'cost_alike', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, a.amount, false
      from (select l.partner_id, l.number, pg_catalog.sum(l.amount_sar * l.alike) as amount
            from work.import_line l where l.kind = 'expense' and l.deleted_at is null and l.alike > 0 group by l.partner_id, l.number) a
      join finance.import_unit u on u.partner_id = a.partner_id and a.number = coalesce(u.transaction_ref, u.invoice_ref)
      where u.record_date between p_from and p_to and u.excluded_by is null
      -- a paid invoice of more than the sales the list gives it: the rest is in no figure (V835)
      union all
      select 'billing_over', 'import', o.number, 'billing', o.partner_id, o.day, o.amount - o.listed, false
      from (select s.number, coalesce(b.partner_id, s.partner_id) as partner_id, coalesce(b.record_date, s.day) as day, s.listed,
                   coalesce(b.fully_paid, s.paid) as paid,
                   -- in files read before that was kept, its lines say it
                   coalesce(b.amount_sar, s.total, (select pg_catalog.sum(n.amount_sar) from work.import_line n
                     where n.partner_id = s.partner_id and n.number = s.number and n.kind = 'item' and n.deleted_at is null)) as amount
            from (select r.invoice_ref as number, (pg_catalog.array_agg(r.partner_id order by r.record_date, r.id))[1] as partner_id,
                         pg_catalog.max(r.record_date) as day, pg_catalog.bool_or(r.fully_paid) as paid, pg_catalog.max(r.invoice_total_sar) as total,
                         coalesce(pg_catalog.sum(r.amount_sar) filter (where w.id is null), 0) as listed
                  from work.import_record r
                  -- a sale its own row cancels counts nothing (V543)
                  left join work.import_record w on w.partner_id = r.partner_id and w.deleted_at is null and w.kind = 'invoice'
                    and w.transaction_ref is null and w.invoice_ref = r.transaction_ref
                    and norm.fold(w.status_text) in ('cancelled', 'canceled', 'void', 'voided')
                  where r.deleted_at is null and r.transaction_ref is not null and r.invoice_ref <> r.transaction_ref
                  group by r.invoice_ref having pg_catalog.count(*) = pg_catalog.count(r.amount_sar)) s
            left join lateral (select i.id, i.partner_id, i.record_date, i.fully_paid, i.amount_sar from work.import_record i
                               where i.deleted_at is null and i.kind = 'invoice' and i.transaction_ref is null and i.invoice_ref = s.number
                               order by i.partner_id = s.partner_id desc, i.id limit 1) b on true
            where not exists (select 1 from finance.import_exclusion e where e.record_id = b.id)) o
      where o.paid and o.day between p_from and p_to and o.amount - o.listed >= 1
      union all
      select 'cost_not_paid', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, u.cost_sar, false
      from finance.import_unit u
      where u.record_date between p_from and p_to and not u.fully_paid and not u.late_paid and u.excluded_by is null
        and coalesce(u.cost_sar, 0) <> 0
      -- a billing invoice counts nothing: one whose sales are not found may stand for sales that are missing
      union all
      select 'billing_alone', 'import', b.number, 'billing', b.partner_id, b.day, b.revenue, false
      from finance.import_billing b where b.day between p_from and p_to and not b.found
      -- a sale still paid by its own row, though the invoice that bills it was cancelled: it counts, and a person looks
      union all
      select 'billing_cancelled', 'import', u.number, u.mapped_kind, u.partner_id, u.record_date, u.revenue_sar, true
      from finance.import_unit u
      join work.import_record r on r.id = u.id
      where u.record_date between p_from and p_to and u.fully_paid and u.excluded_by is null
        and r.transaction_ref is not null and r.invoice_ref <> r.transaction_ref
        and case when exists (select 1 from work.import_record b where b.deleted_at is null and b.partner_id = r.partner_id
                              and b.kind = 'invoice' and b.transaction_ref is null and b.invoice_ref = r.invoice_ref)
                 then exists (select 1 from work.import_record b where b.deleted_at is null and b.partner_id = r.partner_id
                              and b.kind = 'invoice' and b.transaction_ref is null and b.invoice_ref = r.invoice_ref
                              and norm.fold(b.status_text) in ('cancelled', 'canceled', 'void', 'voided'))
                 else coalesce(norm.fold(r.status_text), '') in ('cancelled', 'canceled', 'void', 'voided')
                   -- cancelled before the list named it: the import that read it remembers (V546)
                   or (r.status_text is null
                       and exists (select 1 from work.import_batch i cross join lateral pg_catalog.jsonb_array_elements(i.refused) f
                                   where i.partner_id = r.partner_id and i.deleted_at is null and i.status = 'confirmed'
                                     and i.refused is not null and f ->> 'number' = pg_catalog.upper(r.invoice_ref)
                                     and norm.fold(f ->> 'status') in ('cancelled', 'canceled', 'void', 'voided'))) end
      -- recorded here as cancelled, while the imported sale of that number is paid and counts: a person says which is right.
      -- A cancelled copy of another organisation is how a wrong one is put right (V542), and is not listed.
      union all
      select distinct 'cancelled_here', 'import', c.number, c.unit_kind, c.partner_id, c.day, c.revenue, true
      from cancelled m join sold c on c.own = m.own and (m.partner_id is null or m.partner_id = c.partner_id)
      where c.day between p_from and p_to
      -- a billing invoice cancelled here is listed once, under its own number, with the sales it bills that count
      union all
      select 'cancelled_here', 'import', m.number, 'billing', l.partner_id, pg_catalog.max(c.day), pg_catalog.sum(c.revenue), true
      from cancelled m
      join (select b.number, b.sale, b.partner_id from finance.listed_billing b where b.number in (select x.own from cancelled x)
            union
            select pg_catalog.upper(r.invoice_ref), pg_catalog.upper(coalesce(i.transaction_ref, i.invoice_ref)), r.partner_id
            from finance.billing_sales() s join work.import_record r on r.id = s.bill join work.import_record i on i.id = s.sale
            where exists (select 1 from work.import_record x join cancelled y on y.own = pg_catalog.upper(x.invoice_ref)
                          where x.deleted_at is null and x.billing)) l on l.number = m.own and (m.partner_id is null or m.partner_id = l.partner_id)
      join sold c on c.own = l.sale and c.day between p_from and p_to
      where not exists (select 1 from sold o where o.own = m.own)
        -- cancelled in the file too, it is said there (V549)
        and not exists (select 1 from work.import_record r where r.deleted_at is null and r.transaction_ref is null
                        and pg_catalog.upper(r.invoice_ref) = m.own
                        and norm.fold(r.status_text) in ('cancelled', 'canceled', 'void', 'voided'))
      group by m.number, l.partner_id
    ),
    named as (
      select h.*, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             pg_catalog.row_number() over (order by h.reason, h.created_on desc nulls last, h.number, h.source) as o
      from held h left join partner.partner p on p.id = h.partner_id
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'totals', coalesce((select pg_catalog.jsonb_object_agg(g.reason, pg_catalog.jsonb_build_object('units', g.units, 'amount', g.amount))
                          from (select reason, pg_catalog.count(*)::int as units, coalesce(pg_catalog.sum(amount), 0) as amount
                                from named group by reason) g), '{}'::jsonb),
      'units', (select pg_catalog.count(*)::int from named),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'reason', n.reason, 'source', n.source, 'number', n.number, 'unit_kind', n.unit_kind,
          'partner_id', n.partner_id, 'partner_number', n.partner_number,
          'trade_name_en', n.trade_name_en, 'trade_name_ar', n.trade_name_ar,
          'created_on', n.created_on, 'amount', n.amount, 'counted', n.counted) order by n.o)
        from named n where n.o <= 500), '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 500 from named))
  );
end
$function$;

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
