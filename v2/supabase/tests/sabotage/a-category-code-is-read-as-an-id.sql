-- Sabotage: a-category-code-is-read-as-an-id
-- Breaks: sql:ACH-17
-- Expect: invalid input syntax for type uuid
-- The shape is checked beside the cast again, so with many plans a code is read as an id (V568).
create or replace function perf.category_in(p_plan uuid, p_category text) returns perf.achievement_category
language sql stable security definer set search_path = ''
as $$
  select c.* from perf.achievement_category c
  where c.plan_id = p_plan and c.deleted_at is null
    and (c.code = pg_catalog.upper(pg_catalog.btrim(p_category))
         or (p_category ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and c.id = p_category::uuid))
$$;
