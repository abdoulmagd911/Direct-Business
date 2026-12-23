-- Sabotage: a-year-before-counts-days
-- Breaks: sql:RPT-04
-- Expect: February after a leap year holds the 29th
-- The year before ends as many days after its start as the period has (V361 undone): across a leap year it is a day off.
do $x$
begin
  execute replace(pg_get_functiondef('report.sections_now(uuid)'::regprocedure),
    $f$(r.period_end + 1 - interval '1 year')::date - 1)$f$,
    $f$(r.period_start - interval '1 year')::date + (r.period_end - r.period_start))$f$);
end
$x$;
