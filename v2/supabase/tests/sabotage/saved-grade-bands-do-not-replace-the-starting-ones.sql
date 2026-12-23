-- Sabotage: saved-grade-bands-do-not-replace-the-starting-ones
-- Breaks: sql:APR-04
-- Expect: saved grade bands replace the starting ones
-- The bands in force are always the starting ones.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.bands()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'if exists (select 1 from appraisal.grade_band g where g.deleted_at is null) then') = 0 then
    raise exception 'sabotage out of date: the saved-bands test moved';
  end if;
  execute pg_catalog.replace(src, 'if exists (select 1 from appraisal.grade_band g where g.deleted_at is null) then', 'if false then');
end
$$;
