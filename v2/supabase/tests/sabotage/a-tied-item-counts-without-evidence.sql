-- Sabotage: a-tied-item-counts-without-evidence
-- Breaks: sql:APR-05
-- Expect: with evidence, of both years
-- An achievement with no evidence counts too.
do $sab$
declare d text := pg_get_functiondef('appraisal.evidence_of(appraisal.appraisal)'::regprocedure);
begin
  if position('and not (perf.achievement_flags(x) ->> ''no_evidence'')::boolean' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'and not (perf.achievement_flags(x) ->> ''no_evidence'')::boolean', '');
end
$sab$;
