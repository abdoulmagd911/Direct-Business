-- Sabotage: a-merge-overrules-the-kept-credit-limit
-- Breaks: sql:MRG-03
-- Expect: when both have a limit the kept one's stands
-- A merge moves the merged organisation's limit over although the kept one has its own (V589).
do $$
declare
  was text := pg_get_functiondef('partner.partner_merge(uuid, uuid, text)'::regprocedure);
  now_ text := replace(was, 'if not exists (select 1 from partner.credit_limit c where c.partner_id = p_kept', 'if true or not exists (select 1 from partner.credit_limit c where c.partner_id = p_kept');
begin
  if now_ = was then
    raise exception 'the sabotage found nothing to break';
  end if;
  execute now_;
end
$$;
