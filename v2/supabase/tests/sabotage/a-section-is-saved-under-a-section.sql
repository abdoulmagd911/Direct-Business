-- Sabotage: a-section-is-saved-under-a-section
-- Breaks: sql:APR-04
-- Expect: a section does not sit under a section
-- A node is saved wherever it is put.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.template_node_save(uuid, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'if not coalesce(appraisal.place_ok(knd, par.kind), false) then') = 0 then
    raise exception 'sabotage out of date: the place check moved';
  end if;
  execute pg_catalog.replace(src, 'if not coalesce(appraisal.place_ok(knd, par.kind), false) then', 'if false then');
end
$$;
