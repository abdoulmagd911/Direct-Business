-- Sabotage: a-board-shows-a-member-every-card
-- Breaks: sql:PIPE-13
-- Expect: each reader gets the cards and the level the rule gives
-- A member who sees only their own cards gets the whole board (V367, V700).
do $x$
begin
  execute replace(pg_get_functiondef('pipeline.card_rows(text,uuid,uuid[],uuid,uuid,uuid,boolean)'::regprocedure),
    $f$lvl <> 'own'$f$,
    $f$true$f$);
end
$x$;
