-- Sabotage: a-switched-off-module-keeps-a-leaver
-- Breaks: sql:LEAVE-07
-- Expect: the window offers no_cards the work of deal
-- A module that is switched off is open to nobody, so whoever holds some of it could never be marked as left (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$not core.page_off('pipeline')$f$,
    $f$true$f$);
end
$x$;
