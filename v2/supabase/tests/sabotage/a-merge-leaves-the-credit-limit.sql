-- Sabotage: a-merge-leaves-the-credit-limit
-- Breaks: sql:MRG-03
-- Expect: moves to a kept one without any
-- A merge leaves the merged organisation's credit limit on the archived record, and the kept one has none (V589).
do $$
declare
  was text := pg_get_functiondef('partner.partner_merge(uuid, uuid, text)'::regprocedure);
  now_ text := replace(was, 'update partner.credit_limit set partner_id = p_kept where', 'update partner.credit_limit set partner_id = p_kept where false and');
begin
  if now_ = was then
    raise exception 'the sabotage found nothing to break';
  end if;
  execute now_;
end
$$;
