-- Sabotage: a-handed-over-task-tells-nobody
-- Breaks: sql:LEAVE-01
-- Expect: the new owner is told of each
-- A task handed over in a leaving tells its new owner nothing (V456).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$perform notify.push_assigned(p_to, 'assigned', 'work.task', t.id);$f$,
    $f$null;$f$);
end
$x$;
