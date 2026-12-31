-- Sabotage: a-leavers-partners-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of a does not go to no_partners
-- The hand-over does not ask whether the receiver can open the partners (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$where authz.level_of(p_to, partner.side_page(s.side)) < 'view'$f$,
    $f$where false$f$);
end
$x$;
