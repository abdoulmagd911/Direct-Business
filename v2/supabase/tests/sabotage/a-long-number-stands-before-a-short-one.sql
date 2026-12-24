-- Sabotage: a-long-number-stands-before-a-short-one
-- Breaks: sql:PIPE-13
-- Expect: stands after the 999th
-- Numbers are ordered as words, so 1000 stands before 999 (V368).
do $x$
begin
  execute replace(pg_get_functiondef('pipeline.number_order(text)'::regprocedure),
    $f$pg_catalog.lpad(pg_catalog.split_part(p_number, '-', 3), 12, '0')$f$,
    $f$pg_catalog.split_part(p_number, '-', 3)$f$);
end
$x$;
