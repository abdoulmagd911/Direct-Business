-- Sabotage: a-teams-total-is-called-ones-own
-- Breaks: sql:ACH-16
-- Expect: counts their team
-- A member's total of their whole team is called Mine.
do $$
declare
  was text := pg_get_functiondef('perf.achievements_whose(jsonb)'::regprocedure);
  now_ text := replace(was, $r$then 'team'$r$, $r$then 'mine'$r$);
begin
  if now_ = was then raise exception 'the sabotage found nothing to change'; end if;
  execute now_;
end $$;
