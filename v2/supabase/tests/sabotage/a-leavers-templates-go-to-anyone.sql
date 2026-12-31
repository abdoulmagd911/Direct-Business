-- Sabotage: a-leavers-templates-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of tpl does not go to no_tasks
-- The hand-over does not ask about the recurring templates, which make tasks for their owner (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$and (authz.level_of(p_to, 'tasks') < 'view'$f$,
    $f$and (false$f$);
end
$x$;
