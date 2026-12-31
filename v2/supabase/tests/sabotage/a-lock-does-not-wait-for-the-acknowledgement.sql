-- Sabotage: a-lock-does-not-wait-for-the-acknowledgement
-- Breaks: sql:APR-08
-- Expect: no lock before the person has acknowledged
-- The evaluator locks from calibration although the person has not acknowledged.
do $sab$
declare d text := pg_get_functiondef('appraisal.lock(uuid, text, integer)'::regprocedure);
begin
  if position('and appraisal.step_hidden(a.cycle_id, ''acknowledged'')' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'and appraisal.step_hidden(a.cycle_id, ''acknowledged'')', '');
end
$sab$;
