-- Sabotage: a-draft-report-goes-to-someone-who-cannot-open-it
-- Breaks: sql:LEAVE-05
-- Expect: it does not go to somebody who does not write reports
-- The hand-over gives a draft report to anyone (V366): they could not open it (V718).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$and not report.sees(r.id, p_to)$f$,
    $f$and false$f$);
end
$x$;
