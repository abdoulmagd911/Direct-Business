-- Sabotage: a-manager-reads-the-set-up
-- Breaks: sql:APR-04
-- Expect: a manager does not read the set-up
-- The set-up read asks only for Own on Appraisal.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.setup()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'authz.require(''appraisal'', ''full'')') = 0 then
    raise exception 'sabotage out of date: the level check moved';
  end if;
  execute pg_catalog.replace(src, 'authz.require(''appraisal'', ''full'')', 'authz.require(''appraisal'', ''own'')');
end
$$;
