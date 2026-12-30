-- Sabotage: a-kpi-in-riyals-is-left-out-of-what-changed
-- Breaks: sql:RPT-07
-- Expect: a KPI counted in riyals is in the list
-- The list hides what the report shows (V505, V776).
do $x$
declare
  was text := pg_get_functiondef('report.facts(jsonb)'::regprocedure);
  body text := replace(was, $f$coalesce((r.v ->> 'hidden')::boolean, false)$f$, $f$coalesce((r.v ->> 'hidden')::boolean, r.v ->> 'unit' = 'sar', false)$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
