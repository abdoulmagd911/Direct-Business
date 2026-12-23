-- Sabotage: a-blank-plan-copies-the-categories
-- Breaks: sql:PCE-05
-- Expect: a blank plan opens with no category at all
-- A blank plan is seeded with the starting categories.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.plan_add(uuid, integer, text, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, '  if src.id is not null then
    insert into perf.achievement_category') = 0 then
    raise exception 'sabotage out of date: the copy branch moved';
  end if;
  execute pg_catalog.replace(src, '  if src.id is not null then
    insert into perf.achievement_category', '  if src.id is null then perform perf.categories_seed(pid); end if;
  if src.id is not null then
    insert into perf.achievement_category');
end
$$;
