-- Sabotage: a-leavers-task-partners-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of about does not go to no_partners
-- A task goes to somebody who cannot see its partner, which Hand over on the task refuses (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$where partner.level_of(p_to, t.partner_id) < 'view'$f$,
    $f$where false$f$);
end
$x$;
