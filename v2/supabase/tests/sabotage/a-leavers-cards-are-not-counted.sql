-- Sabotage: a-leavers-cards-are-not-counted
-- Breaks: sql:LEAVE-04
-- Expect: open cards are open work
-- A leaver's Pipeline cards are not counted as open work, so they are switched off holding them (V363 undone).
do $x$
begin
  execute replace(pg_get_functiondef('core.open_work(uuid)'::regprocedure),
    $f$from pipeline.open_cards(p_person))$f$,
    $f$from pipeline.open_cards(p_person) where false)$f$);
end
$x$;
