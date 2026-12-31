-- Sabotage: the-list-of-appraisals-says-the-first-name
-- Breaks: sql:APR-08
-- Expect: their own page says the step by its new name
-- A person's page says a renamed step by the name it had.
do $sab$
declare d text := pg_get_functiondef('appraisal.list(uuid)'::regprocedure);
begin
  if position('''step_name'', appraisal.step_name(a.cycle_id, a.step)' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '''step_name'', appraisal.step_name(a.cycle_id, a.step)', '''step_name'', null');
end
$sab$;
