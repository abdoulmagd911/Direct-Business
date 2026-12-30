-- Sabotage: a-board-asks-for-every-card
-- Breaks: sql:PIPE-13
-- Expect: a board asks for each department once
-- The board asks for the reader's departments again for every card (V367 undone).
do $x$
begin
  execute replace(pg_get_functiondef('pipeline.card_rows(text,uuid,uuid[],uuid,uuid,uuid,boolean)'::regprocedure),
    $f$case when d.seen and$f$,
    $f$case when work.sees_department($2, x.department_id) and$f$);
end
$x$;
