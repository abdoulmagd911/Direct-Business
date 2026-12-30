-- Sabotage: the-managers-side-shows-early
-- Breaks: sql:APR-07
-- Expect: side is not in the person's Activity before calibration
-- The person reads a score's changes whatever the step.
do $sab$
declare d text := pg_get_functiondef('appraisal.score_visible(uuid, uuid)'::regprocedure);
begin
  if position('a.step in (''calibration'', ''acknowledged'', ''locked'')' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'a.step in (''calibration'', ''acknowledged'', ''locked'')', 'true');
end
$sab$;
