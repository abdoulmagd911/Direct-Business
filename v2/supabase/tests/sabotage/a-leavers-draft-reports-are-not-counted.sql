-- Sabotage: a-leavers-draft-reports-are-not-counted
-- Breaks: sql:LEAVE-05
-- Expect: a draft is open work
-- A draft report is not open work, so its person is switched off holding it (V366 undone).
do $x$
begin
  execute replace(pg_get_functiondef('core.open_work(uuid)'::regprocedure),
    $f$where r.person_id = p_person and$f$,
    $f$where false and$f$);
end
$x$;
