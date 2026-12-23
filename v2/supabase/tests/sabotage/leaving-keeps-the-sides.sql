-- Sabotage: leaving-keeps-the-sides
-- Breaks: sql:LEAVE-01
-- Expect: person.open_work
-- Leaving hands over tasks, items and projects but forgets the organisations the person owns (V452).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$where x.person_id = p_from and x.deleted_at is null and (x.effective_to$f$,
    $f$where false and x.person_id = p_from and x.deleted_at is null and (x.effective_to$f$);
end
$x$;
