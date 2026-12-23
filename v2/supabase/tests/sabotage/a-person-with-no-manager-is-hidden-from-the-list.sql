-- Sabotage: a-person-with-no-manager-is-hidden-from-the-list
-- Breaks: sql:APR-03
-- Expect: a person with no manager is listed, marked
-- The Scoring read drops the people who have no manager instead of listing them, marked.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.home()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'p.kind = ''staff'' and (adm or p.manager_id = me)') = 0 then
    raise exception 'sabotage out of date: the startable join moved';
  end if;
  execute pg_catalog.replace(src, 'p.kind = ''staff'' and (adm or p.manager_id = me)', 'p.kind = ''staff'' and p.manager_id is not null and (adm or p.manager_id = me)');
end
$$;
