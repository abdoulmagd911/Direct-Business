-- Sabotage: a-points-table-in-use-is-removed
-- Breaks: sql:APR-04
-- Expect: a points table an item uses is not removed
-- A points table is removed while an item is scored by it.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.points_table_remove(text)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'raise exception using errcode = ''P0001'', message = ''appraisal.in_use'';') = 0 then
    raise exception 'sabotage out of date: the in-use refusal moved';
  end if;
  execute pg_catalog.replace(src, 'raise exception using errcode = ''P0001'', message = ''appraisal.in_use'';', 'null;');
end
$$;
