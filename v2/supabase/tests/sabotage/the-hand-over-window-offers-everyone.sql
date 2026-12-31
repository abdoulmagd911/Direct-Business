-- Sabotage: the-hand-over-window-offers-everyone
-- Breaks: sql:LEAVE-07
-- Expect: and the window does not offer no_tasks the work of a
-- The window offers people whom the hand-over then refuses (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.person_open_work(uuid)'::regprocedure),
    $f$and core.hand_over_gap(p_id, x.id) is null$f$,
    $f$$f$);
end
$x$;
