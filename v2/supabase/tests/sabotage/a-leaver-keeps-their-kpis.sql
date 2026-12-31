-- Sabotage: a-leaver-keeps-their-kpis
-- Breaks: sql:LEAVE-06
-- Expect: person.open_work
-- The hand-over leaves the KPIs with the leaver.
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$where r.id in (select x.id from perf.kpis_held(p_from) x)$f$,
    $f$where false$f$);
end
$x$;
