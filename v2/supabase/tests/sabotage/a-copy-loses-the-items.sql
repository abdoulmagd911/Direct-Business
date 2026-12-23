-- Sabotage: a-copy-loses-the-items
-- Breaks: sql:APR-04
-- Expect: a copy carries every section and item
-- A copy of a template carries only its top level.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.template_copy(uuid, text)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'join d on d.id = c.parent_id where c.deleted_at is null)') = 0 then
    raise exception 'sabotage out of date: the copy walk moved';
  end if;
  execute pg_catalog.replace(src, 'join d on d.id = c.parent_id where c.deleted_at is null)', 'join d on d.id = c.parent_id where false)');
end
$$;
