-- Sabotage: a-hidden-acknowledged-step-stops-the-lock
-- Breaks: sql:APR-08
-- Expect: with Acknowledged hidden the evaluator locks from calibration
-- Nobody may lock an appraisal whose cycle has no step to acknowledge at.
do $sab$
declare d text := pg_get_functiondef('appraisal.get(uuid)'::regprocedure);
begin
  if position('or a.step = ''calibration'' and no_ack' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'or a.step = ''calibration'' and no_ack', 'or false');
end
$sab$;
