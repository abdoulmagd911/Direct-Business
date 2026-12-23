-- Sabotage: a-leavers-closed-cards-move-too
-- Breaks: sql:LEAVE-04
-- Expect: open cards are open work
-- A won card counts as open and goes with the leaver's open ones (V363).
do $x$
begin
  execute replace(pg_get_functiondef('pipeline.open_cards(uuid)'::regprocedure),
    $f$('won', $f$,
    $f$($f$);
end
$x$;
