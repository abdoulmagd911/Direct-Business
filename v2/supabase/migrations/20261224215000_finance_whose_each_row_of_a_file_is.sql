-- Landing 91 (V548): a file of the whole company is imported in one go. The database says whose each of its rows is, and
-- each organisation's rows then go through that organisation's own import, preview and Confirm, with every rule of it.
-- Forward only (V103); no table changes.

-- Whose each row is: by the client number the file gives; with none given, by its number when one organisation already has
-- it. A client number is a whole number, "990571.0" being 990571; anything else is no client number. One nobody has is never
-- replaced by whoever has the invoice. An invoice the file gives several client numbers fits only when they are all one
-- organisation's. A row that says an invoice does not count goes to whoever has the invoice, so it stops counting there. A
-- copy a person excluded points at nobody. A row that does not clearly fit one organisation is answered with why, never guessed.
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
      select (e ->> 'row_no')::int as row_no,
             case when pg_catalog.jsonb_typeof(e -> 'client_ids') = 'array' then e -> 'client_ids'
                  else pg_catalog.jsonb_build_array(e -> 'client_id') end as clients,
             nullif(pg_catalog.btrim(e ->> 'transaction_ref'), '') as txn, nullif(pg_catalog.btrim(e ->> 'invoice_ref'), '') as inv,
             coalesce((e ->> 'only_stored')::boolean, false) as only_stored
      from pg_catalog.jsonb_array_elements(p_rows) e
    ), given as materialized (
      select f.row_no, c.raw, case when w.said ~ '^[0-9٠-٩۰-۹]+([.]0*)?$'
                                   then norm.key('payments_client_id', pg_catalog.regexp_replace(w.said, '[.]0*$', '')) end as client
      from f cross join lateral pg_catalog.jsonb_array_elements_text(f.clients) c(raw)
      cross join lateral (select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.normalize(c.raw, 'NFKC'),
                            '[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]', '', 'g')) as said) w
      where w.said <> ''
    ), named as materialized (
      select g.row_no, pg_catalog.count(distinct coalesce(g.client, g.raw)) as given,
             case when pg_catalog.count(distinct d.partner_id) = 1 and pg_catalog.bool_and(d.partner_id is not null)
                  then pg_catalog.min(d.partner_id::text)::uuid end as partner_id
      from given g
      left join partner.identifier d on d.kind = 'payments_client_id' and d.value_key = g.client and d.deleted_at is null
      group by g.row_no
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
      select f.row_no, n.row_no is not null as client, n.given > 1 and n.partner_id is null as clients,
             case when n.given > 1 and n.partner_id is null then null
                  when f.only_stored and s.n = 1 then s.partner_id
                  when n.partner_id is not null then n.partner_id
                  when n.row_no is null and s.n = 1 then s.partner_id end as partner_id,
             coalesce(s.n, 0) as n
      from f left join named n on n.row_no = f.row_no left join stored s on s.row_no = f.row_no
    )
    select pg_catalog.jsonb_build_object(
      'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('row_no', w.row_no, 'partner_id', p.id,
                'why', case when p.id is not null then null when w.partner_id is not null then 'archived'
                            when w.clients then 'clients' when w.client then 'client_unknown'
                            when w.n > 1 then 'several' else 'nobody' end)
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
