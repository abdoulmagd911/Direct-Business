-- Sabotage: the-codes-reasons-are-open-to-anyone
-- Breaks: sql:CODE-04
-- Expect: a person with no level on Discount codes reads no reasons
-- The reasons read asks for no level on the Discount codes page.
create or replace function finance.codes_reasons(p_code uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin

  if not exists (select 1 from partner.identifier d
                 where d.id = p_code and d.kind = 'discount_code' and d.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return pg_catalog.jsonb_build_object(
    'uses', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'use_id', u.id, 'reason', u.reason, 'source', u.source,
        'recorded_by', u.created_by, 'recorded_at', u.created_at) order by u.created_at, u.id)
      from finance.code_use u where u.code_id = p_code and u.deleted_at is null), '[]'::jsonb),
    'attributions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', a.id, 'reason', a.reason,
        'recorded_by', a.created_by, 'recorded_at', a.created_at) order by a.created_at, a.id)
      from finance.code_attribution a where a.code_id = p_code and a.deleted_at is null), '[]'::jsonb));
end
$$;
