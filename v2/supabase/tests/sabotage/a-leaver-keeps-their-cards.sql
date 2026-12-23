-- Sabotage: a-leaver-keeps-their-cards
-- Breaks: sql:LEAVE-04
-- Expect: person.open_work
-- The hand-over forgets the leaver's Pipeline cards (V363).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$from pipeline.open_cards(p_from) loop$f$,
    $f$from pipeline.open_cards(p_from) where false loop$f$);
end
$x$;
