-- Sabotage: a-long-number-is-cut
-- Breaks: sql:PIPE-13
-- Expect: the 1,000th card has a number of its own
-- A number longer than its width loses its last digits, so the 1,000th card asks for the 100th's (V368 undone).
do $x$
begin
  execute replace(pg_get_functiondef('core.format_number(text,integer,integer,integer)'::regprocedure),
    $f$greatest(width, pg_catalog.length(n::text))$f$,
    $f$width$f$);
end
$x$;
