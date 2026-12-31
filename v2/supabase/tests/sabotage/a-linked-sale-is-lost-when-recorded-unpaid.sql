-- Sabotage: a-linked-sale-is-lost-when-recorded-unpaid
-- Breaks: sql:ACH-19
-- Expect: and so does the achievement
-- A linked imported sale is read only when its month is closed (V784).
do $$
declare
  was text := pg_get_functiondef('perf.linked_units(uuid[])'::regprocedure);
  now_ text := replace(was, 'u.source = ''import'' and u.partner_id = m.partner_id', 'u.source = ''import'' and u.frozen and u.partner_id = m.partner_id');
begin
  if now_ = was then
    raise exception 'the sabotage found nothing to break';
  end if;
  execute now_;
end
$$;
