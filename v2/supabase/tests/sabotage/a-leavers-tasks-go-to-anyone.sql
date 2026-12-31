-- Sabotage: a-leavers-tasks-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of a does not go to no_tasks
-- The hand-over does not ask whether the receiver can open the tasks (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$or authz.level_of(p_to, 'tasks') < 'view') then
    return 'person.cannot_take_tasks';
  end if;
  -- a recurring$f$,
    $f$or false) then
    return 'person.cannot_take_tasks';
  end if;
  -- a recurring$f$);
end
$x$;
