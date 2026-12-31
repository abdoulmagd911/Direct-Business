-- V887: the figures and an Undo stay fast right after a large file. Right after many sales were read, the database can still
-- believe that work.import_record is nearly empty (it was last counted while it was); it then compares every sale with every
-- other one of the organisation. An Undo of a Finance entry, the Overview and Checks then passed the 8 seconds the app is
-- given, until the database counted the table again by itself, about a minute later. No figure, table or right changes.

-- Has the table counted again when it holds far more rows than the database knows of, or when this file brought more than half
-- of them: a load that was taken back leaves its number of rows behind but not what the database learned of them, so the same
-- load again looks counted when it is not. It reads at most twice what is known or brought, and a load of many small files
-- counts at most once each time the table doubles; when somebody else is counting it already, it leaves that to them.
create function work.import_count_again(p_brought int) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  known bigint := (select greatest(c.reltuples, 0)::bigint * 2 + 200 from pg_catalog.pg_class c
                   where c.oid = 'work.import_record'::regclass);
  brought bigint := coalesce(p_brought, 0)::bigint * 2;
  held bigint := (select pg_catalog.count(*) from (select 1 from work.import_record limit greatest(known, brought) + 1) x);
begin
  if held > known or (p_brought > 200 and held < brought) then
    analyze (skip_locked) work.import_record;
  end if;
end
$$;
revoke all on function work.import_count_again(int) from public;

-- The check that nothing counts twice, asked twice by every Undo of a Finance entry, no longer depends on that count at all:
-- like the setting it has since V830, this one leaves the database one way to pair the sales, by their numbers.
alter function finance.twice_now() set enable_mergejoin = off;
alter function finance.refuse_twice(text[]) set enable_mergejoin = off;

-- As in 20261225205100, with the count at the end.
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
  -- so the figures and an Undo asked right after a large file are as fast as a minute later (V887)
  perform work.import_count_again(pg_catalog.jsonb_array_length(p_rows));
  return answer || pg_catalog.jsonb_build_object('expense_lines',
    pg_catalog.jsonb_build_object('added', added, 'repeated', repeated));
end
$function$;
