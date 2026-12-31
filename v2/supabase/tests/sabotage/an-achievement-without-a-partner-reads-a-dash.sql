-- Sabotage: an-achievement-without-a-partner-reads-a-dash
-- Breaks: sql:ACH-22
-- Expect: without a partner the line says so in words
-- The place of a partner nobody named holds a dash again (V895).
do $x$
begin
  execute replace(pg_get_functiondef('perf.line_of(uuid,text)'::regprocedure), $f$'a partner'$f$, $f$'—'$f$);
end
$x$;
