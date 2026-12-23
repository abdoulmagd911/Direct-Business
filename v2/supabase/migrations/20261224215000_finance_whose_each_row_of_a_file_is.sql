-- Landing 91 (V548): a file of the whole company is imported in one go. The database says whose each of its rows is, and
-- each organisation's rows then go through that organisation's own import, preview and Confirm, with every rule of it.
-- Forward only (V103); no table changes.

-- Whose each row is: by the client number the file gives, else by its number when one organisation already has it. A row
-- that says an invoice does not count goes to whoever has the invoice, so it stops counting there. A copy a person
-- excluded points at nobody. A row nobody can be named for is answered with why, and is never guessed.
create function work.import_route(p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := authz.require('finance', 'own');
begin
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'rows';
  end if;
  return (
    with f as materialized (
      select (e ->> 'row_no')::int as row_no, norm.key('payments_client_id', e ->> 'client_id') as client,
             nullif(pg_catalog.btrim(e ->> 'transaction_ref'), '') as txn, nullif(pg_catalog.btrim(e ->> 'invoice_ref'), '') as inv,
             coalesce((e ->> 'only_stored')::boolean, false) as only_stored
      from pg_catalog.jsonb_array_elements(p_rows) e
    ), named as materialized (
      select f.row_no, d.partner_id from f
      join partner.identifier d on d.kind = 'payments_client_id' and d.value_key = f.client and d.deleted_at is null
    ), held_by as materialized (
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.transaction_ref = f.txn
      where r.deleted_at is null and r.kind <> 'promo'
      union
      select f.row_no, r.id, r.partner_id from f
      join work.import_record r on r.invoice_ref = f.inv
      where r.deleted_at is null and r.kind <> 'promo'
    ), stored as materialized (
      select h.row_no, pg_catalog.count(distinct h.partner_id) as n, pg_catalog.min(h.partner_id::text)::uuid as partner_id
      from held_by h
      where not exists (select 1 from finance.import_unit_live u where u.id = h.id and u.excluded_by is not null)
      group by h.row_no
    ), who as (
      select f.row_no, f.client,
             case when f.only_stored and s.n = 1 then s.partner_id
                  when n.partner_id is not null then n.partner_id
                  when s.n = 1 then s.partner_id end as partner_id,
             coalesce(s.n, 0) as n
      from f left join named n on n.row_no = f.row_no left join stored s on s.row_no = f.row_no
    )
    select pg_catalog.jsonb_build_object(
      'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('row_no', w.row_no, 'partner_id', p.id,
                'why', case when p.id is not null then null when w.partner_id is not null then 'archived'
                            when w.n > 1 then 'several' when w.client is not null then 'client_unknown' else 'nobody' end)
              order by w.row_no), '[]'::jsonb),
      'organisations', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id,
                'name_en', coalesce(o.trade_name_en, o.trade_name_ar, o.number), 'name_ar', coalesce(o.trade_name_ar, o.trade_name_en, o.number))
              order by coalesce(o.trade_name_en, o.trade_name_ar, o.number), o.id)
              from partner.partner o where o.id in (select x.partner_id from who x) and o.deleted_at is null and o.archived_at is null), '[]'::jsonb))
    from who w left join partner.partner p on p.id = w.partner_id and p.deleted_at is null and p.archived_at is null);
end $$;
revoke all on function work.import_route(jsonb) from public, anon, authenticated;
grant execute on function work.import_route(jsonb) to authenticated;
create function api.import_route(p_rows jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform work.import_require();
  return work.import_route(p_rows);
end $$;
revoke all on function api.import_route(jsonb) from public, anon, authenticated;
grant execute on function api.import_route(jsonb) to authenticated;
create index import_record_transaction_any on work.import_record (transaction_ref) where deleted_at is null and transaction_ref is not null;
create index import_record_invoice_any on work.import_record (invoice_ref) where deleted_at is null and invoice_ref is not null;
