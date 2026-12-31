-- Sabotage: a-step-is-renamed-under-a-running-appraisal
-- Breaks: sql:APR-08
-- Expect: no new name once somebody is started
-- The names of the steps move while people are being appraised.
do $sab$
declare d text := pg_get_functiondef('appraisal.cycle_step_frozen()'::regprocedure);
begin
  if position('(is_en, is_ar, is_hidden) is distinct from (was_en, was_ar, was_hidden)' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '(is_en, is_ar, is_hidden) is distinct from (was_en, was_ar, was_hidden)', 'false');
end
$sab$;
