-- Sabotage: leaving-drops-a-later-side
-- Breaks: sql:LEAVE-01
-- Expect: passes whole
-- An organisation the leaver was to own from a later day is dropped instead of passing to the new owner (V452).
do $x$
begin
  execute replace(pg_get_functiondef('core.hand_over(uuid,uuid)'::regprocedure),
    $f$      insert into partner.side_owner (partner_id, side, person_id, effective_from, effective_to, reason)
      values (m.partner_id, m.side, p_to, m.effective_from, m.effective_to, 'handed over');
$f$,
    $f$$f$);
end
$x$;
