-- A category named by its code is never read as an id (V568). perf.category_in() takes a category by its code or its id:
-- it checked the shape first and cast after it, both in one AND. The database may take the two in either order, and does
-- once there are many plans: it then looks the id up in its index, reads "PROBLEM" as an id and refuses the write. A CASE
-- fixes the order. Forward only (V103); same answer, same grants.
create or replace function perf.category_in(p_plan uuid, p_category text) returns perf.achievement_category
language sql stable security definer set search_path = ''
as $$
  select c.* from perf.achievement_category c
  where c.plan_id = p_plan and c.deleted_at is null
    and (c.code = pg_catalog.upper(pg_catalog.btrim(p_category))
         or c.id = case when p_category ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then p_category::uuid end)
$$;
