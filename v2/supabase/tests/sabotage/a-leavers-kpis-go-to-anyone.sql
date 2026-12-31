-- Sabotage: a-leavers-kpis-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of a does not go to no_kpis
-- The hand-over does not ask whether the receiver can open the KPIs (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$or authz.level_of(p_to, 'kpis') < 'view'$f$,
    $f$or false$f$);
end
$x$;
