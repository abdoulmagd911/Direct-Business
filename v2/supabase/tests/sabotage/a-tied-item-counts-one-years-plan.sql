-- Sabotage: a-tied-item-counts-one-years-plan
-- Breaks: sql:APR-05
-- Expect: of both years
-- Only the plan of the cycle's first year is counted.
do $sab$
declare d text := pg_get_functiondef('appraisal.evidence_of(appraisal.appraisal)'::regprocedure);
begin
  if position('and n.category_code in (c.code, up.code)' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'and n.category_code in (c.code, up.code)', 'and n.category_code in (c.code, up.code)
                         and c.plan_id in (select p.id from perf.plan p where p.year = extract(year from y.starts_on))');
end
$sab$;
