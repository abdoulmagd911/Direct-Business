-- Sabotage: a-new-item-ignores-the-cap-setting
-- Breaks: sql:APR-04
-- Expect: a new item takes the starting cap
-- A new item takes a fixed 110 % cap again.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.template_node_save(uuid, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, '(appraisal.conf(''item_cap_pct'') #>> ''{}'')::numeric') = 0 then
    raise exception 'sabotage out of date: the cap read moved';
  end if;
  execute pg_catalog.replace(src, '(appraisal.conf(''item_cap_pct'') #>> ''{}'')::numeric', '110');
end
$$;
