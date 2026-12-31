-- Sabotage: a-new-name-is-not-said-on-an-issued-report
-- Breaks: sql:RPT-09
-- Expect: one change since it was issued
-- An achievement's line is compared by its day alone, so a new name in it goes unsaid (V58, V773).
do $x$
declare
  was text := pg_get_functiondef('report.facts(jsonb)'::regprocedure);
  body text := replace(was, $f$'en', r.v -> 'en', 'ar', r.v -> 'ar', 'on', r.v -> 'on'$f$, $f$'on', r.v -> 'on'$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
