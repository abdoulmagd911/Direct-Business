-- Sabotage: a-board-shows-other-departments-cards
-- Breaks: sql:PIPE-13
-- Expect: each reader gets the cards and the level the rule gives
-- The board forgets which departments the reader sees (V367).
do $x$
begin
  execute replace(pg_get_functiondef('pipeline.card_rows(text,uuid,uuid[],uuid,uuid,uuid,boolean)'::regprocedure),
    $f$case when d.seen and$f$,
    $f$case when$f$);
end
$x$;
