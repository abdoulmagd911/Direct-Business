-- Sabotage: a-locked-result-is-worked-out-again
-- Breaks: sql:APR-06
-- Expect: the result is stored, not worked out again
-- A locked appraisal's scores are worked out on every read.
do $sab$
declare d text := pg_get_functiondef('appraisal.compute(uuid, text)'::regprocedure);
begin
  if position('if a.step = ''locked'' and' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'if a.step = ''locked'' and', 'if false and');
end
$sab$;
