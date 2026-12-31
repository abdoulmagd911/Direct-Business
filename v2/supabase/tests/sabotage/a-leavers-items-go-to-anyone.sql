-- Sabotage: a-leavers-items-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of item does not go to no_tasks
-- The hand-over forgets the tasks that the leaver only has an action item in (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$where i.owner_id = p_from and i.deleted_at is null and i.done_on is null
                                  and x.deleted_at$f$,
    $f$where false and i.owner_id = p_from and i.deleted_at is null and i.done_on is null
                                  and x.deleted_at$f$);
end
$x$;
