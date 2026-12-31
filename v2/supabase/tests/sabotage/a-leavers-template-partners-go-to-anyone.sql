-- Sabotage: a-leavers-template-partners-go-to-anyone
-- Breaks: sql:LEAVE-07
-- Expect: the work of tplp does not go to no_partners
-- A repeating task about a partner goes to somebody who cannot see that partner (V886).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over_gap(uuid,uuid)'::regprocedure),
    $f$and partner.level_of(p_to, k.partner_id) < 'view'$f$,
    $f$and false$f$);
end
$x$;
