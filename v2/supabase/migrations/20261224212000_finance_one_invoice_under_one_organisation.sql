-- Landing 87 (V542): one invoice sits under one organisation. A Direct number names one document, so the same invoice or
-- transaction number arriving for a second organisation is the same sale a second time: it was stored again and counted
-- twice. Such a row is now held at the import, naming the organisation that has it, in the preview and again when the
-- import is confirmed. What is already stored is not touched, and a row this organisation already has goes on being
-- updated. Forward only (V103).

-- ================================================================ which rows of a file another organisation already has
-- Answers only the rows to hold: the row's number, and the organisation that has the document. `recorded` is a document
-- typed here instead of imported; its organisation can still be unknown.
create function work.import_elsewhere(p_partner uuid, p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
begin
  perform authz.require('finance', 'own');
  if p_partner is null or not exists (select 1 from partner.partner where id = p_partner and deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  return coalesce((
    with asked as materialized (
      select (x ->> 'row_no')::int as row_no, x ->> 'kind' as kind,
             nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(x ->> 'transaction_ref', ''))), '') as txn,
             nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(x ->> 'invoice_ref', ''))), '') as inv
      from pg_catalog.jsonb_array_elements(p_rows) x
      where x ->> 'kind' in ('invoice', 'transaction', 'expense')
        and not coalesce((x ->> 'only_stored')::boolean, false)
    ),
    -- the numbers a row is known by: an expense only by its transaction, a listed transaction by both
    numbers as (
      select a.row_no, 'transaction' as of_kind, a.txn as number from asked a where a.kind <> 'invoice' and a.txn is not null
      union all
      select a.row_no, 'invoice', a.inv from asked a where a.kind <> 'expense' and a.inv is not null
    ),
    stored as materialized (
      select r.partner_id, r.kind, r.created_at, pg_catalog.upper(pg_catalog.btrim(r.transaction_ref)) as txn,
             pg_catalog.upper(pg_catalog.btrim(r.invoice_ref)) as inv
      from work.import_record r where r.deleted_at is null and r.kind in ('transaction', 'invoice')
    ),
    held_by as (
      select s.partner_id, v.of_kind, v.number, s.created_at, false as recorded
      from stored s cross join lateral (values ('transaction', s.txn), ('invoice', s.inv)) v(of_kind, number)
      where v.number is not null
    ),
    typed as (
      select m.partner_id, case when i.kind = 'transaction' then 'transaction' else 'invoice' end as of_kind, n.number,
             i.created_at, true as recorded
      from (select distinct number from numbers) n
      join finance.invoice i on pg_catalog.upper(pg_catalog.btrim(i.ref)) = n.number and i.deleted_at is null
        and i.kind in ('transaction', 'standalone', 'billing')
      cross join lateral finance.partner_match(i.id) m
    ),
    -- a row this organisation already has is an update of its own row, never held
    own as (
      select distinct a.row_no from asked a join stored s on s.partner_id = p_partner
        and ((a.kind = 'invoice' and s.inv = a.inv) or (a.kind <> 'invoice' and s.txn = a.txn))
    ),
    found as (
      select distinct on (n.row_no) n.row_no, n.number, h.partner_id, h.recorded
      from numbers n
      join (select * from held_by union all select * from typed) h on h.of_kind = n.of_kind and h.number = n.number
      where h.partner_id is distinct from p_partner and not exists (select 1 from own o where o.row_no = n.row_no)
      order by n.row_no, h.partner_id nulls last, h.created_at
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('row_no', f.row_no, 'number', f.number,
             'recorded', f.recorded, 'partner_id', f.partner_id,
             'name_en', coalesce(p.trade_name_en, p.trade_name_ar, p.number), 'name_ar', coalesce(p.trade_name_ar, p.trade_name_en, p.number))
           order by f.row_no)
    from found f left join partner.partner p on p.id = f.partner_id), '[]'::jsonb);
end
$$;
comment on function work.import_elsewhere(uuid, jsonb) is
  'V542: the rows of a file whose invoice or transaction number another organisation already has; the import holds them.';
revoke all on function work.import_elsewhere(uuid, jsonb) from public, anon, authenticated;
grant execute on function work.import_elsewhere(uuid, jsonb) to authenticated;

create function api.import_elsewhere(p_partner uuid, p_rows jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform work.import_require();
  return work.import_elsewhere(p_partner, p_rows);
end
$$;
revoke all on function api.import_elsewhere(uuid, jsonb) from public, anon, authenticated;
grant execute on function api.import_elsewhere(uuid, jsonb) to authenticated;

-- ================================================================ and held when the import is confirmed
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
  out_rows jsonb := '[]'::jsonb;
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
  elsewhere := work.import_elsewhere(batch.partner_id, p_rows);
  settled := work.expense_settle(batch.partner_id,
    coalesce((select pg_catalog.jsonb_agg(x) from pg_catalog.jsonb_array_elements(p_rows) x where x ->> 'kind' = 'expense'), '[]'::jsonb));
  for r in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    select x into taken from pg_catalog.jsonb_array_elements(elsewhere) x where x -> 'row_no' = r -> 'row_no' limit 1;
    if taken is not null and r ->> 'kind' <> 'promo' and not coalesce((r ->> 'only_stored')::boolean, false) then
      held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int, 'reason',
        case when taken ->> 'partner_id' is null
             then 'Already recorded with no organisation yet: held, so it is not counted twice'
             else pg_catalog.format('Already stored under %s: held, so it is not counted twice', taken ->> 'name_en') end);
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
    out_rows := out_rows || r;
  end loop;
  answer := work.import_apply_core(p_batch, out_rows, held, p_decisions);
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
  return answer || pg_catalog.jsonb_build_object('expense_lines',
    pg_catalog.jsonb_build_object('added', added, 'repeated', repeated));
end
$$;
