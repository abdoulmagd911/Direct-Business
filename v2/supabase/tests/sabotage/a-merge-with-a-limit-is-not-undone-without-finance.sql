-- Sabotage: a-merge-with-a-limit-is-not-undone-without-finance
-- Breaks: sql:MRG-03
-- Expect: undo.not_allowed
-- Undo of a merge asks again whether the person may see the credit limit that moved (V783).
do $$
declare
  was text := pg_get_functiondef('audit.undo_allowed(audit.request, uuid)'::regprocedure);
  now_ text := replace(was, 'and c.fields <@ array[''partner_id'']', 'and false');
begin
  if now_ = was then
    raise exception 'the sabotage found nothing to break';
  end if;
  execute now_;
end
$$;
