-- Sabotage: a-leavers-tasks-go-to-another-department
-- Breaks: sql:LEAVE-07
-- Expect: the work of a does not go to elsewhere
-- The hand-over does not ask whether the tasks are of a department the receiver sees (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$where not work.sees_department(p_to, t.department_id)$f$,
    $f$where false$f$);
end
$x$;
