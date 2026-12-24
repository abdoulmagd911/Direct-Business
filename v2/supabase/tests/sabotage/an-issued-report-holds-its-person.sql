-- Sabotage: an-issued-report-holds-its-person
-- Breaks: sql:LEAVE-05
-- Expect: a draft is open work, an issued report is not
-- An issued report counts as open work, and it can never be handed over (V715).
do $x$
begin
  execute replace(pg_get_functiondef('core.open_work(uuid)'::regprocedure),
    $f$and r.status = 'draft'$f$,
    $f$$f$);
end
$x$;
